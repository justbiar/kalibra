import "server-only";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { HOURLY_CAP_MS_PER_TASK } from "@/lib/quiz";
import { getAddress, type Address } from "viem";
import { kalibraPoolAbi } from "@/lib/abi";
import { HttpError, operatorClient, POOL, publicClient, readPool, readStake } from "./chain";
import { db, type Answer, type Epoch } from "./store";
import { ON_L1 } from "@/lib/chain";
import { choiceNum, goldSalt, honeypotTree, taskKey } from "@/lib/signing";

export const LEAF_TYPES = ["uint256", "address", "uint256"] as const;

/** Answers faster than this (active time on the task) are not paid: an auxiliary anti-bot signal. */
export const MIN_ACTIVE_MS = 3_000;

/**
 * Check-task rule. Anyone can miss one question, so a single wrong check answer only loses that answer's pay.
 * The penalty starts when an expert's accuracy on all check tasks of the pool falls below MIN_CHECK_ACCURACY,
 * and only once they have answered at least MIN_CHECKS of them. A single wrong check answer never costs stake.
 */
export const MIN_CHECKS = 3;
export const MIN_CHECK_ACCURACY = 80; // percent

export const REASON_WRONG_CHECK = "wrong answer on a check task";
export const REASON_LOW_ACCURACY = `check accuracy below ${MIN_CHECK_ACCURACY}%`;
export const REASON_TOO_FAST = "answered too fast";

/** What one paid answer earns: the per-answer rate, or for hourly projects its active time (capped) at the hourly rate. */
export function answerPay(rate: bigint, hourly: boolean, activeMs: number): bigint {
  return hourly ? (rate * BigInt(Math.min(activeMs, HOURLY_CAP_MS_PER_TASK))) / 3_600_000n : rate;
}

/**
 * Closes an epoch for a pool:
 *  1. a wrong answer on a check task (honeypot) is not paid; the expert's other answers still are,
 *  2. an expert whose accuracy on the pool's check tasks is below MIN_CHECK_ACCURACY (after MIN_CHECKS of them)
 *     earns nothing this epoch,
 *  3. every signed check answer, right or wrong, is recorded on chain with recordChecks (the committed gold
 *     answer plus the expert's own signed answer, which KalibraPool checks). The contract applies the same rule
 *     itself and lets a slash through only a full challenge window after the last wrong answer, so the right
 *     answers are always on chain before any stake moves; experts it allows are slashed here,
 *  4. every other accepted answer earns ratePerTask,
 *  5. the new cumulative earnings tree is posted on chain with postRoot (vetoable by the company).
 */
export async function settleEpoch(poolIdStr: string) {
  const poolId = BigInt(poolIdStr);
  const meta = await db.getMeta(poolIdStr);
  if (!meta) throw new HttpError(404, "No tasks uploaded for this pool");

  const pool = await readPool(poolId);
  const epochs = await db.getEpochs(poolIdStr);

  // A root the company vetoed is neither the final nor the pending root on chain any more.
  // Only the latest root-posting epoch can be in that state: older ones were finalized or
  // superseded by a later cumulative root that includes them. A veto does not cancel pay: the answers it covered
  // go back to open and are graded again in this epoch. The contract limits vetoes per pool, so after
  // MAX_VETOES the root stands.
  const lastPosted = [...epochs].reverse().find((e) => e.postTx !== "0x" && !e.vetoed);
  if (lastPosted && pool.root !== lastPosted.root && pool.pendingRoot !== lastPosted.root) {
    // Later slash-only epochs copied its values, so they stop counting as a base too.
    for (const e of epochs) if (e.n >= lastPosted.n) e.vetoed = true;
    for (const expert of await db.getExperts(poolIdStr)) {
      const answers = await db.getAnswers(poolIdStr, expert);
      let changed = false;
      for (const a of Object.values(answers)) {
        if (a.epoch === lastPosted.n && a.paid) {
          delete a.epoch;
          delete a.paid;
          a.reason = "re-graded after a company veto";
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
  const hourly = meta.payMode === "hour";
  const cumulative = new Map(base);
  const toRecord: { account: Address; entries: [string, Answer][] }[] = [];
  const pendingWrites: [string, Awaited<ReturnType<typeof db.getAnswers>>][] = [];
  let newlyPaid = 0;

  for (const expert of await db.getExperts(poolIdStr)) {
    const answers = await db.getAnswers(poolIdStr, expert);
    const open = Object.entries(answers).filter(([, a]) => a.epoch === undefined);
    if (open.length === 0) continue;

    const isWrongCheck = (taskId: string, a: Answer) => !!meta.honeypots[taskId] && meta.honeypots[taskId] !== a.choice;
    // Accuracy counts every check task the expert has answered in this pool, settled or not.
    const checks = Object.entries(answers).filter(([taskId]) => meta.honeypots[taskId]);
    const wrongChecks = checks.filter(([taskId, a]) => isWrongCheck(taskId, a)).length;
    const lowAccuracy =
      wrongChecks >= 2 && checks.length >= MIN_CHECKS && (checks.length - wrongChecks) * 100 < checks.length * MIN_CHECK_ACCURACY;

    // Every signed check answer not yet on chain gets recorded, right ones too: that is what keeps a slash fair.
    // The entries are the same objects as `answers`, so marking them recorded below is saved with this expert.
    const unrecorded = checks.filter(([, a]) => a.signed && !a.checkTx);
    if (unrecorded.length) toRecord.push({ account: getAddress(expert), entries: unrecorded });

    let earned = 0n;
    for (const [taskId, a] of open) {
      a.epoch = n;
      if (isWrongCheck(taskId, a)) {
        a.paid = false;
        a.reason = REASON_WRONG_CHECK;
      } else if (lowAccuracy) {
        a.paid = false;
        a.reason = REASON_LOW_ACCURACY;
      } else if (a.activeMs < MIN_ACTIVE_MS) {
        a.paid = false;
        a.reason = REASON_TOO_FAST;
      } else {
        a.paid = true;
        // Hourly projects pay for verified active time on the task, capped per answer.
        earned += answerPay(rate, hourly, a.activeMs);
        newlyPaid++;
      }
    }
    if (earned > 0n) cumulative.set(expert, (cumulative.get(expert) ?? 0n) + earned);
    pendingWrites.push([expert, answers]);
  }

  const wallet = operatorClient();
  const gold = honeypotTree(meta.honeypots, meta.salt);
  const checks: NonNullable<Epoch["checks"]> = [];
  for (const r of toRecord) {
    if (!gold) break;
    const proofs = r.entries.map(([taskId, a]) => {
      const key = taskKey(taskId);
      const goldIndex = [...gold.entries()].find(([, v]) => v[0] === key)![0];
      return {
        taskKey: key,
        goldChoice: choiceNum(meta.honeypots[taskId]),
        goldSalt: goldSalt(meta.salt, taskId),
        goldProof: gold.getProof(goldIndex) as `0x${string}`[],
        answersRoot: a.signed!.root,
        signedAt: BigInt(a.signed!.ts),
        signature: a.signed!.signature,
        expertChoice: choiceNum(a.choice),
        answerProof: a.signed!.proof,
      };
    });
    const tx = await wallet.writeContract({
      address: POOL,
      abi: kalibraPoolAbi,
      functionName: "recordChecks",
      args: [poolId, r.account, proofs],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: tx });
    if (receipt.status !== "success") throw new HttpError(500, `recordChecks reverted: ${tx}`);
    for (const [, a] of r.entries) a.checkTx = tx;
    const wrong = r.entries.filter(([taskId, a]) => meta.honeypots[taskId] !== a.choice).length;
    checks.push({ account: r.account, right: r.entries.length - wrong, wrong, tx });
  }

  // Slash every expert the contract's own rule allows now (the defense window after their last wrong answer passed).
  const slashes: Epoch["slashes"] = [];
  const now = (await publicClient.getBlock()).timestamp;
  for (const expert of await db.getExperts(poolIdStr)) {
    const account = getAddress(expert);
    const [right, wrong, wrongAtLastSlash, lastWrongAt] = await publicClient.readContract({
      address: POOL,
      abi: kalibraPoolAbi,
      functionName: "tallyOf",
      args: [poolId, account],
    });
    const n = right + wrong;
    const allowed =
      n >= MIN_CHECKS &&
      wrong >= 2 &&
      right * 100 < n * MIN_CHECK_ACCURACY &&
      wrong > wrongAtLastSlash &&
      now >= lastWrongAt + pool.challengeWindow;
    if (!allowed) continue;
    const stake = await readStake(poolId, account);
    const amount = stake < pool.minStake ? stake : pool.minStake;
    if (amount === 0n) continue;
    const tx = await wallet.writeContract({ address: POOL, abi: kalibraPoolAbi, functionName: "slash", args: [poolId, account] });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: tx });
    if (receipt.status !== "success") throw new HttpError(500, `slash reverted: ${tx}`);
    slashes.push({ account, amount: amount.toString(), tx });
  }

  // An epoch with no paid answer still records the unpaid ones, the check answers and any slash; it posts no root.
  if (pendingWrites.length === 0 && slashes.length === 0) throw new HttpError(409, "Nothing to settle: no new answers");

  const slashed = slashes.reduce((sum, x) => sum + BigInt(x.amount), 0n);
  const values = [...cumulative.entries()]
    .filter(([, v]) => v > 0n)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([account, v]) => [poolIdStr, getAddress(account), v.toString()] as [string, string, string]);
  const total = values.reduce((s, [, , v]) => s + BigInt(v), 0n);
  // Roots may draw on the slashed pot too; it never goes back to the company.
  const available = pool.budget + pool.slashed + slashed;
  if (total > available) {
    throw new HttpError(409, `Earnings (${total}) exceed the pool budget (${available})`);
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
  const epoch: Epoch = { n, root, total: total.toString(), values, postTx, slashes, checks, at: Date.now() };
  // Epochs with no paid answer post no root (postTx "0x"); they are kept as a record of the slashes and unpaid answers.
  await db.setEpochs(poolIdStr, [...epochs, epoch]);

  return { epoch: n, root, total: total.toString(), postTx, slashes, checks, paidAnswers: newlyPaid };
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
