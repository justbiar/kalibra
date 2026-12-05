// End-to-end check of the qualification test and hourly pay against a live demo deployment.
// Uses two fresh throwaway wallets funded by the demo faucet; no secrets are read.
//   node --no-warnings scripts/e2e-quiz-hourly.ts https://kalibra-demo.selfbiar.workers.dev <hourly pool id>
import { createPublicClient, createWalletClient, http, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { avalancheFuji } from "viem/chains";
import { erc20Abi, kalibraPoolAbi } from "../src/lib/abi.ts";
import { actionMessage, answersTree, type Choice, type SignedAction } from "../src/lib/signing.ts";

const app = process.argv[2] ?? "https://kalibra-demo.selfbiar.workers.dev";
const poolId = process.argv[3] ?? "9";
const POOL = "0x7bba598a6Ae37eC430E5c579023fFC88259F4CC5" as Address;
const USDC = "0x9e1eB567330949E8AA709309fbCc67e5e405560A" as Address;
const pub = createPublicClient({ chain: avalancheFuji, transport: http() });
const ok = (cond: unknown, what: string) => {
  console.log(`${cond ? "PASS" : "FAIL"} ${what}`);
  if (!cond) process.exitCode = 1;
};

function wallet() {
  const account = privateKeyToAccount(generatePrivateKey());
  async function post(path: string, action: SignedAction, payload: unknown, extra: object = {}) {
    const ts = Date.now();
    const signature = await account.signMessage({ message: actionMessage(action, poolId, payload, ts) });
    const r = await fetch(`${app}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...extra, account: account.address, ts, signature, payload }),
    });
    return { status: r.status, json: (await r.json()) as Record<string, any> };
  }
  return { account, post };
}

const quizRes = (await (await fetch(`${app}/api/pools/${poolId}/quiz`)).json()) as { quiz: { questions: { id: string; options: string[] }[] } };
ok(quizRes.quiz && !JSON.stringify(quizRes).includes('"answers"'), "quiz is served without its answers");

// Wallet 1: answers before the test are refused; a failed test locks a retry.
const w1 = wallet();
const tasks = ((await (await fetch(`${app}/api/pools/${poolId}/tasks`)).json()) as { tasks: { id: string }[]; payMode: string });
ok(tasks.payMode === "hour", "pool is hourly");
const early: Record<string, { choice: Choice; activeMs: number }> = { t2: { choice: "A", activeMs: 60_000 } };
const r0 = await w1.post(`/api/pools/${poolId}/answers`, "submit-answers", { answersRoot: answersTree(early).root }, { answers: early });
ok(r0.status === 403 && /qualification/.test(r0.json.error), `answers refused before the test (${r0.status} ${r0.json.error})`);
const wrong = Object.fromEntries(quizRes.quiz.questions.map((q) => [q.id, 99]));
const r1 = await w1.post(`/api/pools/${poolId}/quiz`, "take-quiz", { mode: "take", answers: wrong });
ok(r1.status === 200 && r1.json.result.passed === false, `wrong answers fail (${r1.json.result?.score}/${r1.json.result?.total})`);
const r2 = await w1.post(`/api/pools/${poolId}/quiz`, "take-quiz", { mode: "take", answers: wrong });
ok(r2.status === 429, `retry within 24 h refused (${r2.status})`);

// Wallet 2: passes, stakes, answers with known active time, settles.
const w2 = wallet();
const right = { q1: 1, q2: 1, q3: 0 }; // the hourly sample project's test (scripts/sample-quizzes.ts)
const r3 = await w2.post(`/api/pools/${poolId}/quiz`, "take-quiz", { mode: "take", answers: right });
ok(r3.json.result?.passed === true, `correct answers pass (${r3.json.result?.score}/${r3.json.result?.total})`);

const f = await fetch(`${app}/api/demo/faucet`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ addresses: [w2.account.address] }) });
ok(f.ok, `faucet funded the expert (${f.status})`);
for (let i = 0; i < 20; i++) {
  const bal = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [w2.account.address] });
  const gas = await pub.getBalance({ address: w2.account.address });
  if (bal > 0n && gas > 0n) break;
  await new Promise((r) => setTimeout(r, 3000));
}
const wc = createWalletClient({ account: w2.account, chain: avalancheFuji, transport: http() });
const pool = (await (await fetch(`${app}/api/pools`)).json()).pools.find((p: { id: string }) => p.id === poolId);
const stake = BigInt(pool.minStake);
for (const req of [
  { address: USDC, abi: erc20Abi, functionName: "approve", args: [POOL, stake] },
  { address: POOL, abi: kalibraPoolAbi, functionName: "stake", args: [BigInt(poolId), stake] },
]) {
  const hash = await wc.writeContract(req as never);
  await pub.waitForTransactionReceipt({ hash });
}
ok(true, "approved and staked");

// Opening the tasks starts the server clock. The expert then works ~20 s but the browser claims 26 minutes:
// the server cuts the batch down to the real time that passed, so the pay is for seconds, not minutes.
await fetch(`${app}/api/pools/${poolId}/tasks?address=${w2.account.address}`);
const t0 = Date.now();
await new Promise((r) => setTimeout(r, 20_000));
// t1 and t4 are check tasks (A, B).
const answers: Record<string, { choice: Choice; activeMs: number }> = {
  t1: { choice: "A", activeMs: 3 * 60_000 },
  t2: { choice: "A", activeMs: 2 * 60_000 },
  t3: { choice: "A", activeMs: 20 * 60_000 },
  t4: { choice: "B", activeMs: 1 * 60_000 },
};
const r4 = await w2.post(`/api/pools/${poolId}/answers`, "submit-answers", { answersRoot: answersTree(answers).root }, { answers });
const elapsed = Date.now() - t0;
ok(r4.status === 200 && r4.json.accepted === 4, `answers accepted after passing (${r4.status})`);
ok(r4.json.clamped === true, "a 26 min claim after ~20 s is cut by the server clock");
const r5 = await w2.post(`/api/pools/${poolId}/settle`, "settle", {});
ok(r5.status === 200, `settled (${r5.status} ${JSON.stringify(r5.json).slice(0, 120)})`);
const rate = BigInt(pool.ratePerTask);
const ceiling = (rate * BigInt(elapsed + 5_000)) / 3_600_000n;
const paid = (r5.json.epoch && (await (await fetch(`${app}/api/pools/${poolId}/payouts?address=${w2.account.address}`)).json())) as Record<string, any>;
const mine = BigInt(paid?.mine?.cumulative ?? paid?.epochs?.at(-1)?.values?.find((v: string[]) => v[1].toLowerCase() === w2.account.address.toLowerCase())?.[2] ?? 0);
ok(mine > 0n && mine <= ceiling, `hourly pay = ${mine} units, at most ${ceiling} (${(elapsed / 1000).toFixed(0)} s of real time at ${rate}/h)`);
