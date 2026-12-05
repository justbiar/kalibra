// End-to-end test of the backend + contract against a local anvil chain, or against a live deployment.
//   anvil --port 8546; deploy MockUSDC + KalibraPool; start the app with RPC_URL/CHAIN_ID/POOL_ADDRESS/
//   OPERATOR_PRIVATE_KEY pointing at it; then:
//   node scripts/e2e.ts <app url> <usdc> <pool> <companyKey> <honestKey> <cheaterKey>
// Live chain (MockUSDC only): set E2E_RPC and E2E_CHAIN_ID. Time passes for real instead of evm_increaseTime,
// and the company wallet sends the two experts a little gas. Every transaction hash is printed.
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  parseEventLogs,
  parseUnits,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { kalibraPoolAbi } from "../src/lib/abi.ts";
import { actionMessage, answersTree, honeypotCommitment, type Choice, type SignedAction } from "../src/lib/signing.ts";

const [app, usdc, pool, companyKey, honestKey, cheaterKey] = process.argv.slice(2) as [string, Address, Address, Hex, Hex, Hex];
const rpc = process.env.E2E_RPC || "http://127.0.0.1:8546";
const LIVE = !!process.env.E2E_RPC;
const chain = defineChain({ id: Number(process.env.E2E_CHAIN_ID || 31337), name: "e2e", nativeCurrency: { name: "GAS", symbol: "GAS", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
const pub = createPublicClient({ chain, transport: http(rpc) });
const mockAbi = [
  { type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

const usd = (n: string) => parseUnits(n, 6);
let failures = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra !== undefined ? `  ${JSON.stringify(extra, (_, v) => (typeof v === "bigint" ? v.toString() : v))}` : ""}`);
  if (!cond) failures++;
}

function wallet(key: Hex) {
  const account = privateKeyToAccount(key);
  const w = createWalletClient({ account, chain, transport: http(rpc) });
  return {
    address: account.address,
    async send(address: Address, abi: readonly unknown[], functionName: string, args: unknown[]) {
      const hash = await w.writeContract({ address, abi: abi as never, functionName: functionName as never, args: args as never });
      const r = await pub.waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error(`${functionName} reverted`);
      if (LIVE) console.log(`  tx ${functionName} ${hash}`);
      return r;
    },
    async post(path: string, action: SignedAction, poolId: string, payload: unknown, extra?: object) {
      const ts = Date.now();
      const signature = await account.signMessage({ message: actionMessage(action, poolId, payload, ts) });
      const res = await fetch(app + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...extra, account: account.address, ts, signature, payload }),
      });
      return { status: res.status, body: await res.json() };
    },
    /** Submit answers the way the app does: sign the root of the batch, send the answers alongside. */
    answer(poolId: string, answers: Record<string, { choice: Choice; activeMs: number }>) {
      return this.post(`/api/pools/${poolId}/answers`, "submit-answers", poolId, { answersRoot: answersTree(answers).root }, { answers });
    },
  };
}

const company = wallet(companyKey);
const honest = wallet(honestKey);
const cheater = wallet(cheaterKey);
const bal = (a: Address) => pub.readContract({ address: usdc, abi: mockAbi, functionName: "balanceOf", args: [a] });
const warp = async (s: number) => {
  if (LIVE) return new Promise((r) => setTimeout(r, (s + 5) * 1000));
  await pub.request({ method: "evm_increaseTime" as never, params: [s] as never });
  await pub.request({ method: "evm_mine" as never, params: [] as never });
};

const tasks = [
  { id: "t1", prompt: "Explain reentrancy", a: "good answer", b: "bad answer" },
  { id: "t2", prompt: "17 x 3?", a: "51", b: "54" },
  { id: "t3", prompt: 'Fix this: apiKey: "sk-proj-4fQ9xT2LmZ8vK1rB7nW3yH6cD0aE5gJ"', a: "use env var", b: "fine as is" },
  { id: "t4", prompt: "Is 91 prime?", a: "yes", b: "no, 7 x 13" },
  { id: "t5", prompt: "Capital of Australia?", a: "Canberra", b: "Sydney" },
];
// Three check tasks, so the contract's rule (at least 3 recorded, 2 wrong, under 80%) can apply.
const honeypots = { t2: "A", t4: "B", t5: "A" } as const;

async function createPool(salt: string) {
  await company.send(usdc, mockAbi, "approve", [pool, usd("100")]);
  const now = (await pub.getBlock()).timestamp;
  const r = await company.send(pool, kalibraPoolAbi, "createPool", [usd("20"), usd("2"), now + 3600n, 120n, honeypotCommitment(honeypots, salt), ""]);
  return parseEventLogs({ abi: kalibraPoolAbi, logs: r.logs, eventName: "PoolCreated" })[0].args.poolId.toString();
}

async function main() {
  for (const w of [company, honest, cheater]) await company.send(usdc, mockAbi, "mint", [w.address, usd("100")]);
  if (LIVE) {
    const cw = createWalletClient({ account: privateKeyToAccount(companyKey), chain, transport: http(rpc) });
    for (const w of [honest, cheater]) await pub.waitForTransactionReceipt({ hash: await cw.sendTransaction({ to: w.address, value: parseUnits(process.env.E2E_GAS || "0.02", 18) }) });
  }

  // ---------- pool 1: full happy path + slash ----------
  const salt = toHex("salt-1");
  const pid = await createPool(salt);
  check("pool created", pid !== undefined, { pid });

  const listing = LIVE
    ? { title: "Protocol test: on-chain check rule, veto limit", companyName: "Kalibra (test)", category: "Testing", description: "Automated end-to-end run of the payment guarantees: every check answer is recorded on chain, the contract slashes a cheater only by its own accuracy rule after the defense window, the slashed stake stays away from the company, a staked expert settles, a vetoed epoch is re-graded and paid, a third veto is refused.", requirements: "" }
    : { title: "E2E project", companyName: "E2E Co", category: "Testing", description: "End-to-end test pool.", requirements: "" };
  const badUpload = await honest.post(`/api/pools/${pid}/tasks`, "upload-tasks", pid, { listing, ratePerTask: usd("1").toString(), tasks, honeypots, salt });
  check("non-company cannot upload tasks", badUpload.status === 403, badUpload.body);
  const wrongCommit = await company.post(`/api/pools/${pid}/tasks`, "upload-tasks", pid, { listing, ratePerTask: usd("1").toString(), tasks, honeypots: { t2: "B" }, salt });
  check("honeypots must match on-chain commitment", wrongCommit.status === 400, wrongCommit.body);
  const up = await company.post(`/api/pools/${pid}/tasks`, "upload-tasks", pid, { listing, ratePerTask: usd("1").toString(), tasks, honeypots, salt });
  check("company uploads tasks", up.status === 200, up.body);

  const listed = await (await fetch(`${app}/api/pools/${pid}/tasks?address=${honest.address}`)).json();
  check("tasks API hides honeypots", !JSON.stringify(listed).includes("honeypot") && listed.tasks.length === 5);

  const unstaked = await honest.answer(pid, { t1: { choice: "A", activeMs: 5000 } });
  check("answers need a stake", unstaked.status === 403, unstaked.body);

  for (const w of [honest, cheater]) {
    await w.send(usdc, mockAbi, "approve", [pool, usd("2")]);
    await w.send(pool, kalibraPoolAbi, "stake", [BigInt(pid), usd("2")]);
  }

  // Answers can only claim active time the server clock saw pass since the tasks were opened.
  for (const w of [honest, cheater]) await fetch(`${app}/api/pools/${pid}/tasks?address=${w.address}`);
  await new Promise((r) => setTimeout(r, 20_000));

  const a1 = await honest.answer(pid, {
    t1: { choice: "A", activeMs: 3500 },
    t2: { choice: "A", activeMs: 3500 },
    t3: { choice: "A", activeMs: 1000 },
    t4: { choice: "B", activeMs: 3500 },
    t5: { choice: "A", activeMs: 3500 },
  });
  check("honest expert submits 5 answers", a1.status === 200 && a1.body.accepted === 5, a1.body);
  // The cheater gets two of the three check tasks wrong (t2, t5): 33% accuracy.
  const all = (c: Choice) => Object.fromEntries(tasks.map((t) => [t.id, { choice: c, activeMs: 3500 }]));
  const a2 = await cheater.answer(pid, all("B"));
  check("cheater submits 5 answers", a2.status === 200, a2.body);

  const forged = await fetch(`${app}/api/pools/${pid}/answers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ account: honest.address, ts: Date.now(), signature: "0x" + "11".repeat(65), payload: { answersRoot: "0x" + "22".repeat(32) }, answers: { t1: { choice: "A", activeMs: 5000 } } }),
  });
  check("forged signature rejected", forged.status === 401, forged.status);

  const tampered = await honest.post(`/api/pools/${pid}/answers`, "submit-answers", pid, { answersRoot: answersTree({ t1: { choice: "A" } }).root }, { answers: { t1: { choice: "B", activeMs: 5000 } } });
  check("answers must match the signed root", tampered.status === 400, tampered.body);

  const outsider = wallet(toHex(crypto.getRandomValues(new Uint8Array(32))));
  const outsiderSettle = await outsider.post(`/api/pools/${pid}/settle`, "settle", pid, {});
  check("only the company or a staked expert can settle", outsiderSettle.status === 403, outsiderSettle.body);

  // A staked expert settles: pay does not wait on the company.
  const s1 = await honest.post(`/api/pools/${pid}/settle`, "settle", pid, {});
  check("staked expert settles epoch 1", s1.status === 200, s1.body);
  // honest: t1, t2, t4, t5 paid, t3 too fast (1s) -> 4 USDC; cheater under 80% on checks -> 0, not slashed yet
  check("honest earns 4 answers, cheater earns nothing", s1.body.total === usd("4").toString() && s1.body.paidAnswers === 4 && s1.body.slashes.length === 0, s1.body);
  const tally = (a: Address) => pub.readContract({ address: pool, abi: kalibraPoolAbi, functionName: "tallyOf", args: [BigInt(pid), a] });
  const [hr, hw] = await tally(honest.address);
  const [cr, cw] = await tally(cheater.address);
  check("every check answer is on chain, right ones too", hr === 3 && hw === 0 && cr === 1 && cw === 2, { honest: [hr, hw], cheater: [cr, cw] });

  let earlySlash = false;
  try {
    await company.send(pool, kalibraPoolAbi, "slash", [BigInt(pid), cheater.address]);
  } catch {
    earlySlash = true;
  }
  check("nobody can slash inside the defense window", earlySlash);

  let p = await (await fetch(`${app}/api/pools/${pid}/payouts?address=${honest.address}`)).json();
  check("no proof before challenge window ends", p.mine === null && p.pending !== null, p.pending);

  await warp(121);
  p = await (await fetch(`${app}/api/pools/${pid}/payouts?address=${honest.address}`)).json();
  check("proof after window", p.mine?.cumulative === usd("4").toString(), p.mine);

  const before = await bal(honest.address);
  await honest.send(pool, kalibraPoolAbi, "claim", [BigInt(pid), BigInt(p.mine.cumulative), p.mine.proof]);
  check("honest claims 4 USDC on chain", (await bal(honest.address)) - before === usd("4"));

  const cp = await (await fetch(`${app}/api/pools/${pid}/payouts?address=${cheater.address}`)).json();
  check("cheater has nothing to claim", cp.mine === null);

  // After the defense window the contract's rule lets the slash through; the stake goes to the slashed pot.
  const s2a = await company.post(`/api/pools/${pid}/settle`, "settle", pid, {});
  check("after the window, settle slashes the cheater", s2a.status === 200 && s2a.body.slashes.length === 1, s2a.body);
  check("cheater stake slashed on chain", (await pub.readContract({ address: pool, abi: kalibraPoolAbi, functionName: "stakeOf", args: [BigInt(pid), cheater.address] })) === 0n);
  const after = await pub.readContract({ address: pool, abi: kalibraPoolAbi, functionName: "getPool", args: [BigInt(pid)] });
  check("slashed stake is held apart from the company's budget", after.slashed === usd("2") && after.budget === usd("19.5"), { slashed: after.slashed, budget: after.budget });

  const again = await company.post(`/api/pools/${pid}/settle`, "settle", pid, {});
  check("second settle with no new answers is refused", again.status === 409, again.body);

  // ---------- pool 2: company vetoes the root ----------
  const salt2 = toHex("salt-2");
  const pid2 = await createPool(salt2);
  await company.post(`/api/pools/${pid2}/tasks`, "upload-tasks", pid2, { listing, ratePerTask: usd("1").toString(), tasks, honeypots, salt: salt2 });
  await honest.send(usdc, mockAbi, "approve", [pool, usd("2")]);
  await honest.send(pool, kalibraPoolAbi, "stake", [BigInt(pid2), usd("2")]);
  // The server clock counts active time from when the tasks were opened (and from the last batch after that).
  const openTasks = async () => {
    await fetch(`${app}/api/pools/${pid2}/tasks?address=${honest.address}`);
    await new Promise((r) => setTimeout(r, 7_000));
  };
  await openTasks();
  await honest.answer(pid2, { t1: { choice: "A", activeMs: 5000 } });
  const s2 = await company.post(`/api/pools/${pid2}/settle`, "settle", pid2, {});
  check("pool 2 settle", s2.status === 200, s2.body);
  await company.send(pool, kalibraPoolAbi, "vetoRoot", [BigInt(pid2)]);
  await warp(121);
  const p2 = await (await fetch(`${app}/api/pools/${pid2}/payouts?address=${honest.address}`)).json();
  check("vetoed root is not claimable", p2.mine === null && p2.pending === null);
  await new Promise((r) => setTimeout(r, 7_000));
  await honest.answer(pid2, { t3: { choice: "A", activeMs: 5000 } });
  const s3 = await honest.post(`/api/pools/${pid2}/settle`, "settle", pid2, {});
  check("after a veto, the vetoed work is graded again and paid with the new work", s3.status === 200 && s3.body.total === usd("2").toString(), s3.body);
  const ans = await (await fetch(`${app}/api/pools/${pid2}/tasks?address=${honest.address}`)).json();
  check("re-graded answer is paid", ans.answers.t1.paid === true, ans.answers.t1);
  await company.send(pool, kalibraPoolAbi, "vetoRoot", [BigInt(pid2)]);
  await honest.post(`/api/pools/${pid2}/settle`, "settle", pid2, {});
  let vetoLimited = false;
  try {
    await company.send(pool, kalibraPoolAbi, "vetoRoot", [BigInt(pid2)]);
  } catch {
    vetoLimited = true;
  }
  check("third veto is refused: the root stands", vetoLimited);

  console.log(failures === 0 ? "\nALL PASSED" : `\n${failures} FAILED`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
