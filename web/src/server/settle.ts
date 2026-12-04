import "server-only";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { getAddress, stringToHex, type Address } from "viem";
import { kalibraPoolAbi } from "@/lib/abi";
import { HttpError, operatorClient, POOL, publicClient, readPool, readStake } from "./chain";
import { db, type Epoch } from "./store";
import { ON_L1 } from "@/lib/chain";

export const LEAF_TYPES = ["uint256", "address", "uint256"] as const;

/** Answers faster than this (active time on the task) are not paid: an auxiliary anti-bot signal. */
export const MIN_ACTIVE_MS = 3_000;

/**
 * Closes an epoch for a pool:
 *  1. experts who got a honeypot wrong are slashed on chain and earn nothing this epoch,
 *  2. everyone else earns ratePerTask for each accepted answer,
 *  3. the new cumulative earnings tree is posted on chain with postRoot (vetoable by the company).
 */
export async function settleEpoch(poolIdStr: string) {
  const poolId = BigInt(poolIdStr);
  const meta = await db.getMeta(poolIdStr);
  if (!meta) throw new HttpError(404, "No tasks uploaded for this pool");

  const pool = await readPool(poolId);
  const epochs = await db.getEpochs(poolIdStr);

  // A root the company vetoed is neither the final nor the pending root on chain any more.
  // Only the latest root-posting epoch can be in that state: older ones were finalized or
  // superseded by a later cumulative root that includes them.
  const lastPosted = [...epochs].reverse().find((e) => e.postTx !== "0x" && !e.vetoed);
  if (lastPosted && pool.root !== lastPosted.root && pool.pendingRoot !== lastPosted.root) {
    // Later slash-only epochs copied its values, so they stop counting as a base too.
    for (const e of epochs) if (e.n >= lastPosted.n) e.vetoed = true;
    for (const expert of await db.getExperts(poolIdStr)) {
      const answers = await db.getAnswers(poolIdStr, expert);
      let changed = false;
      for (const a of Object.values(answers)) {
        if (a.epoch === lastPosted.n && a.paid) {
          a.paid = false;
          a.reason = "epoch vetoed by company";
          changed = true;
        }
      }
      if (changed) await db.setAnswers(poolIdStr, expert, answers);
    }
  }

  const base = new Map<string, bigint>();
  const lastValid = [...epochs].reverse().find((e) => !e.vetoed);
  for (const [, account, amount] of lastValid?.values ?? []) base.set(account.toLowerCase(), BigInt(amount));

  const n = (epochs.at(-1)?.n ?? 0) + 1;
  const rate = BigInt(meta.ratePerTask);
  const cumulative = new Map(base);
  const toSlash: { account: Address; amount: bigint }[] = [];
  const pendingWrites: [string, Awaited<ReturnType<typeof db.getAnswers>>][] = [];
  let newlyPaid = 0;

  for (const expert of await db.getExperts(poolIdStr)) {
    const answers = await db.getAnswers(poolIdStr, expert);
    const open = Object.entries(answers).filter(([, a]) => a.epoch === undefined);
    if (open.length === 0) continue;

    const failedHoneypot = open.some(([taskId, a]) => meta.honeypots[taskId] && meta.honeypots[taskId] !== a.choice);
    if (failedHoneypot) {
      const stake = await readStake(poolId, getAddress(expert));
      const amount = stake < pool.minStake || pool.minStake === 0n ? stake : pool.minStake;
      if (amount > 0n) toSlash.push({ account: getAddress(expert), amount });
    }

    let earned = 0n;
    for (const [, a] of open) {
      a.epoch = n;
      if (failedHoneypot) {
        a.paid = false;
        a.reason = "failed a honeypot task this epoch";
      } else if (a.activeMs < MIN_ACTIVE_MS) {
        a.paid = false;
        a.reason = "answered too fast";
      } else {
        a.paid = true;
        earned += rate;
        newlyPaid++;
      }
    }
    if (earned > 0n) cumulative.set(expert, (cumulative.get(expert) ?? 0n) + earned);
    pendingWrites.push([expert, answers]);
  }

  if (newlyPaid === 0 && toSlash.length === 0) throw new HttpError(409, "Nothing to settle: no new answers");

  const slashed = toSlash.reduce((s, x) => s + x.amount, 0n);
  const values = [...cumulative.entries()]
    .filter(([, v]) => v > 0n)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([account, v]) => [poolIdStr, getAddress(account), v.toString()] as [string, string, string]);
  const total = values.reduce((s, [, , v]) => s + BigInt(v), 0n);
  if (total > pool.budget + slashed) {
    throw new HttpError(409, `Earnings (${total}) exceed the pool budget (${pool.budget + slashed})`);
  }

  const wallet = operatorClient();
  const slashes: Epoch["slashes"] = [];
  for (const s of toSlash) {
    const tx = await wallet.writeContract({
      address: POOL,
      abi: kalibraPoolAbi,
      functionName: "slash",
      args: [poolId, s.account, s.amount, stringToHex("honeypot", { size: 32 })],
    });
    await publicClient.waitForTransactionReceipt({ hash: tx });
    slashes.push({ account: s.account, amount: s.amount.toString(), tx });
  }

  let root: `0x${string}` = pool.root;
  let postTx: `0x${string}` = "0x";
  if (newlyPaid > 0) {
    const tree = StandardMerkleTree.of(values, [...LEAF_TYPES]);
    root = tree.root as `0x${string}`;
    postTx = await wallet.writeContract({
      address: POOL,
      abi: kalibraPoolAbi,
      functionName: "postRoot",
      args: [poolId, root, total],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: postTx });
    if (receipt.status !== "success") throw new HttpError(500, `postRoot reverted: ${postTx}`);
  }

  for (const [expert, answers] of pendingWrites) await db.setAnswers(poolIdStr, expert, answers);
  const epoch: Epoch = { n, root, total: total.toString(), values, postTx, slashes, at: Date.now() };
  // Slash-only epochs post no root (postTx "0x"); they are kept as a record of the slashes.
  await db.setEpochs(poolIdStr, [...epochs, epoch]);

  return { epoch: n, root, total: total.toString(), postTx, slashes, paidAnswers: newlyPaid };
}

/** Proof for `account` against the root that is final on chain (what claim() checks). */
export async function payoutFor(poolIdStr: string, account?: Address) {
  const pool = await freshPool(BigInt(poolIdStr));
  const epochs = await db.getEpochs(poolIdStr);
  const finalEpoch = [...epochs].reverse().find((e) => e.root === pool.root && e.postTx !== "0x");
  const pendingEpoch = pool.pendingPostedAt > 0n ? epochs.find((e) => e.root === pool.pendingRoot) : undefined;

  let mine: { cumulative: string; proof: string[] } | null = null;
  if (account && finalEpoch) {
    const tree = StandardMerkleTree.of(finalEpoch.values, [...LEAF_TYPES]);
    for (const [i, v] of tree.entries()) {
      if (v[1].toLowerCase() === account.toLowerCase()) mine = { cumulative: v[2], proof: tree.getProof(i) };
    }
  }

  return {
    finalRoot: pool.root,
    finalTotal: pool.rootTotal.toString(),
    pending: pendingEpoch
      ? {
          root: pendingEpoch.root,
          total: pendingEpoch.total,
          finalizesAt: Number(pool.pendingPostedAt + pool.challengeWindow),
        }
      : null,
    // Published leaf lists: anyone can rebuild each root from these values.
    epochs: epochs.map((e) => ({ n: e.n, root: e.root, total: e.total, values: e.values, postTx: e.postTx, slashes: e.slashes, vetoed: !!e.vetoed })),
    mine,
  };
}

/**
 * An L1 makes blocks only when there are transactions, so on a quiet Kalibra L1 the latest block can be minutes old
 * and a read of the pool still sees a root as pending after its challenge window ended in real time.
 * When that happens the operator sends one empty transaction (gas is the platform's own KALI) so the chain's clock
 * catches up, then the pool is read again. On C-Chain blocks keep coming and this never fires.
 */
async function freshPool(poolId: bigint) {
  const pool = await readPool(poolId);
  if (!ON_L1 || pool.pendingPostedAt === 0n) return pool;
  const finalizesAt = pool.pendingPostedAt + BigInt(pool.challengeWindow);
  if (BigInt(Math.floor(Date.now() / 1000)) < finalizesAt) return pool;
  const latest = await publicClient.getBlock();
  if (latest.timestamp >= finalizesAt) return pool;
  const op = operatorClient();
  const hash = await op.sendTransaction({ to: op.account.address, value: 0n });
  await publicClient.waitForTransactionReceipt({ hash });
  return readPool(poolId);
}
