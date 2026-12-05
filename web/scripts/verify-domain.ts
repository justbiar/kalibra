// Verifies the operator wallet's domain on a Kalibra deployment, using the site's own .well-known/kalibra.txt.
//   node --no-warnings scripts/verify-domain.ts https://kalibra.selfbiar.workers.dev
// Reads PRIVATE_KEY (the operator) from ../.env and never prints it.
import { readFileSync } from "node:fs";
import type { Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { actionMessage } from "../src/lib/signing.ts";

const app = process.argv[2] ?? "https://kalibra.selfbiar.workers.dev";
const domain = process.argv[3] ?? new URL(app).host;
const env = readFileSync(new URL("../../.env", import.meta.url), "utf8");
const pk = env.match(/^PRIVATE_KEY=(0x[0-9a-fA-F]{64})\s*$/m)?.[1] as Hex | undefined;
if (!pk) throw new Error("PRIVATE_KEY missing in ../.env");
const account = privateKeyToAccount(pk);
const payload = { domain };
const ts = Date.now();
const signature = await account.signMessage({ message: actionMessage("verify-domain", "0", payload, ts) });
const r = await fetch(`${app}/api/company/${account.address}/domain`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ account: account.address, ts, signature, payload }),
});
console.log(r.status, await r.text());
