// Adds the qualification tests from sample-quizzes.ts to the operator's Turkish sample projects on a deployment.
//   node --no-warnings scripts/set-quizzes.ts https://kalibra-demo.selfbiar.workers.dev
// Reads PRIVATE_KEY (the operator) from ../.env and never prints it.
import { readFileSync } from "node:fs";
import type { Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { actionMessage } from "../src/lib/signing.ts";
import { quizFor } from "./sample-quizzes.ts";

const app = process.argv[2] ?? "https://kalibra-demo.selfbiar.workers.dev";
const env = readFileSync(new URL("../../.env", import.meta.url), "utf8");
const pk = env.match(/^PRIVATE_KEY=(0x[0-9a-fA-F]{64})\s*$/m)?.[1] as Hex | undefined;
if (!pk) throw new Error("PRIVATE_KEY missing in ../.env");
const account = privateKeyToAccount(pk);

const { pools } = (await (await fetch(`${app}/api/pools`)).json()) as {
  pools: { id: string; company: string; hasQuiz: boolean; listing: { title: string } | null }[];
};
for (const p of pools) {
  if (p.company.toLowerCase() !== account.address.toLowerCase() || p.hasQuiz || !p.listing) continue;
  const quiz = quizFor(p.listing.title);
  if (!quiz) continue;
  const payload = { mode: "set", quiz };
  const ts = Date.now();
  const signature = await account.signMessage({ message: actionMessage("set-quiz", p.id, payload, ts) });
  const r = await fetch(`${app}/api/pools/${p.id}/quiz`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ account: account.address, ts, signature, payload }),
  });
  console.log(`pool ${p.id} ${r.status}`, await r.text());
}
