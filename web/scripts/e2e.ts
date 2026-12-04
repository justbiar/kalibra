// End-to-end test of the backend + contract against a local anvil chain.
//   anvil --port 8546; deploy MockUSDC + KalibraPool; start the app with RPC_URL/CHAIN_ID/POOL_ADDRESS/
//   OPERATOR_PRIVATE_KEY pointing at it; then:
//   node scripts/e2e.ts <app url> <usdc> <pool> <companyKey> <honestKey> <cheaterKey>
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
import { actionMessage, honeypotCommitment, type SignedAction } from "../src/lib/signing.ts";

const [app, usdc, pool, companyKey, honestKey, cheaterKey] = process.argv.slice(2) as [string, Address, Address, Hex, Hex, Hex];
const rpc = "http://127.0.0.1:8546";
const chain = defineChain({ id: 31337, name: "anvil", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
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
      return r;
    },
    async post(path: string, action: SignedAction, poolId: string, payload: unknown) {
      const ts = Date.now();
      const signature = await account.signMessage({ message: actionMessage(action, poolId, payload, ts) });
      const res = await fetch(app + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ account: account.address, ts, signature, payload }),
      });
      return { status: res.status, body: await res.json() };
    },
  };
}

const company = wallet(companyKey);
const honest = wallet(honestKey);
const cheater = wallet(cheaterKey);
const bal = (a: Address) => pub.readContract({ address: usdc, abi: mockAbi, functionName: "balanceOf", args: [a] });
const warp = async (s: number) => {
  await pub.request({ method: "evm_increaseTime" as never, params: [s] as never });
  await pub.request({ method: "evm_mine" as never, params: [] as never });
};

const tasks = [
  { id: "t1", prompt: "Explain reentrancy", a: "good answer", b: "bad answer" },
  { id: "t2", prompt: "17 x 3?", a: "51", b: "54" },
  { id: "t3", prompt: 'Fix this: apiKey: "sk-proj-4fQ9xT2LmZ8vK1rB7nW3yH6cD0aE5gJ"', a: "use env var", b: "fine as is" },
];
const honeypots = { t2: "A" } as const;

async function createPool(salt: string) {
  await company.send(usdc, mockAbi, "approve", [pool, usd("100")]);
  const now = (await pub.getBlock()).timestamp;
  const r = await company.send(pool, kalibraPoolAbi, "createPool", [usd("20"), usd("2"), now + 3600n, 120n, honeypotCommitment(honeypots, salt), ""]);
  return parseEventLogs({ abi: kalibraPoolAbi, logs: r.logs, eventName: "PoolCreated" })[0].args.poolId.toString();
}

async function main() {
  for (const w of [company, honest, cheater]) await company.send(usdc, mockAbi, "mint", [w.address, usd("100")]);

  // ---------- pool 1: full happy path + slash ----------
  const salt = toHex("salt-1");
  const pid = await createPool(salt);
  check("pool created", pid !== undefined, { pid });

  const listing = { title: "E2E project", companyName: "E2E Co", category: "Testing", description: "End-to-end test pool.", requirements: "" };
  const badUpload = await honest.post(`/api/pools/${pid}/tasks`, "upload-tasks", pid, { listing, ratePerTask: usd("1").toString(), tasks, honeypots, salt });
  check("non-company cannot upload tasks", badUpload.status === 403, badUpload.body);
  const wrongCommit = await company.post(`/api/pools/${pid}/tasks`, "upload-tasks", pid, { listing, ratePerTask: usd("1").toString(), tasks, honeypots: { t2: "B" }, salt });
  check("honeypots must match on-chain commitment", wrongCommit.status === 400, wrongCommit.body);
  const up = await company.post(`/api/pools/${pid}/tasks`, "upload-tasks", pid, { listing, ratePerTask: usd("1").toString(), tasks, honeypots, salt });
  check("company uploads tasks", up.status === 200, up.body);

  const listed = await (await fetch(`${app}/api/pools/${pid}/tasks?address=${honest.address}`)).json();
  check("tasks API hides honeypots", !JSON.stringify(listed).includes("honeypot") && listed.tasks.length === 3);

  const unstaked = await honest.post(`/api/pools/${pid}/answers`, "submit-answers", pid, { answers: { t1: { choice: "A", activeMs: 5000 } } });
  check("answers need a stake", unstaked.status === 403, unstaked.body);

  for (const w of [honest, cheater]) {
    await w.send(usdc, mockAbi, "approve", [pool, usd("2")]);
    await w.send(pool, kalibraPoolAbi, "stake", [BigInt(pid), usd("2")]);
  }

  const a1 = await honest.post(`/api/pools/${pid}/answers`, "submit-answers", pid, {
    answers: { t1: { choice: "A", activeMs: 5000 }, t2: { choice: "A", activeMs: 4000 }, t3: { choice: "A", activeMs: 1000 } },
  });
  check("honest expert submits 3 answers", a1.status === 200 && a1.body.accepted === 3, a1.body);
  const a2 = await cheater.post(`/api/pools/${pid}/answers`, "submit-answers", pid, {
    answers: { t1: { choice: "B", activeMs: 5000 }, t2: { choice: "B", activeMs: 5000 }, t3: { choice: "B", activeMs: 5000 } },
  });
  check("cheater submits 3 answers", a2.status === 200, a2.body);

  const forged = await fetch(`${app}/api/pools/${pid}/answers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ account: honest.address, ts: Date.now(), signature: "0x" + "11".repeat(65), payload: { answers: {} } }),
  });
  check("forged signature rejected", forged.status === 401, forged.status);

  const notCompanySettle = await honest.post(`/api/pools/${pid}/settle`, "settle", pid, {});
  check("only company/operator can settle", notCompanySettle.status === 403, notCompanySettle.body);

  const s1 = await company.post(`/api/pools/${pid}/settle`, "settle", pid, {});
  check("settle epoch 1", s1.status === 200, s1.body);
  // honest: t1 + t2 paid, t3 too fast (1s) -> 2 USDC; cheater failed honeypot -> 0 and slashed
  check("honest earns 2 answers, cheater slashed", s1.body.total === usd("2").toString() && s1.body.slashes.length === 1 && s1.body.paidAnswers === 2);
  check("cheater stake slashed on chain", (await pub.readContract({ address: pool, abi: kalibraPoolAbi, functionName: "stakeOf", args: [BigInt(pid), cheater.address] })) === 0n);

  let p = await (await fetch(`${app}/api/pools/${pid}/payouts?address=${honest.address}`)).json();
  check("no proof before challenge window ends", p.mine === null && p.pending !== null, p.pending);

  await warp(121);
  p = await (await fetch(`${app}/api/pools/${pid}/payouts?address=${honest.address}`)).json();
  check("proof after window", p.mine?.cumulative === usd("2").toString(), p.mine);

  const before = await bal(honest.address);
  await honest.send(pool, kalibraPoolAbi, "claim", [BigInt(pid), BigInt(p.mine.cumulative), p.mine.proof]);
  check("honest claims 2 USDC on chain", (await bal(honest.address)) - before === usd("2"));

  const cp = await (await fetch(`${app}/api/pools/${pid}/payouts?address=${cheater.address}`)).json();
  check("cheater has nothing to claim", cp.mine === null);

  const again = await company.post(`/api/pools/${pid}/settle`, "settle", pid, {});
  check("second settle with no new answers is refused", again.status === 409, again.body);

  // ---------- pool 2: company vetoes the root ----------
  const salt2 = toHex("salt-2");
  const pid2 = await createPool(salt2);
  await company.post(`/api/pools/${pid2}/tasks`, "upload-tasks", pid2, { listing, ratePerTask: usd("1").toString(), tasks, honeypots, salt: salt2 });
  await honest.send(usdc, mockAbi, "approve", [pool, usd("2")]);
  await honest.send(pool, kalibraPoolAbi, "stake", [BigInt(pid2), usd("2")]);
  await honest.post(`/api/pools/${pid2}/answers`, "submit-answers", pid2, { answers: { t1: { choice: "A", activeMs: 5000 } } });
  const s2 = await company.post(`/api/pools/${pid2}/settle`, "settle", pid2, {});
  check("pool 2 settle", s2.status === 200, s2.body);
  await company.send(pool, kalibraPoolAbi, "vetoRoot", [BigInt(pid2)]);
  await warp(121);
  const p2 = await (await fetch(`${app}/api/pools/${pid2}/payouts?address=${honest.address}`)).json();
  check("vetoed root is not claimable", p2.mine === null && p2.pending === null);
  await honest.post(`/api/pools/${pid2}/answers`, "submit-answers", pid2, { answers: { t3: { choice: "A", activeMs: 5000 } } });
  const s3 = await company.post(`/api/pools/${pid2}/settle`, "settle", pid2, {});
  check("after veto, next epoch pays only new work", s3.status === 200 && s3.body.total === usd("1").toString(), s3.body);
  const ans = await (await fetch(`${app}/api/pools/${pid2}/tasks?address=${honest.address}`)).json();
  check("vetoed answer marked unpaid", ans.answers.t1.paid === false && /veto/.test(ans.answers.t1.reason), ans.answers.t1);

  console.log(failures === 0 ? "\nALL PASSED" : `\n${failures} FAILED`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
