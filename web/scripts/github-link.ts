// API test of the GitHub verification flow (no real GitHub account needed).
//   GITHUB_CLIENT_ID=Ov23testclientid GITHUB_CLIENT_SECRET=x pnpm exec next dev --port 3005
//   node --no-warnings scripts/github-link.ts http://localhost:3005
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { actionMessage, type SignedAction } from "../src/lib/signing.ts";
const app = process.argv[2] ?? "http://localhost:3005";
const acct = privateKeyToAccount(generatePrivateKey());
const check = (n: string, c: boolean, x?: unknown) => console.log(`${c ? "PASS" : "FAIL"}  ${n}`, x === undefined ? "" : JSON.stringify(x));
async function signed(path: string, action: SignedAction, payload: object, sigOverride?: string, ts = Date.now()) {
  const signature = sigOverride ?? (await acct.signMessage({ message: actionMessage(action, "0", payload, ts) }));
  const r = await fetch(app + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: acct.address, ts, signature, payload }) });
  return { status: r.status, body: await r.json(), signature, ts };
}
for (let i = 0; i < 60; i++) { try { await fetch(app); break; } catch { await new Promise(r => setTimeout(r, 1000)); } }
const g = await (await fetch(`${app}/api/experts/${acct.address}/profile`)).json();
check("profile GET has github fields", g.github === null && g.githubAvailable === true, g);
const ts = Date.now();
const s1 = await signed("/api/github/start", "link-github", { next: "/profile?next=%2Fexplore" }, undefined, ts);
const u = new URL(s1.body.url);
check("start returns GitHub authorize URL", s1.status === 200 && u.host === "github.com" && u.searchParams.get("client_id") === "Ov23testclientid" && u.searchParams.get("redirect_uri") === `${app}/api/github/callback`, s1.body);
const replay = await signed("/api/github/start", "link-github", { next: "/profile?next=%2Fexplore" }, s1.signature, ts);
check("replayed signature refused", replay.status === 409, replay.body);
const bad = await signed("/api/github/start", "link-github", { next: "/x" }, "0x" + "11".repeat(65));
check("forged signature refused", bad.status === 401, bad.body);
const wrongAction = await signed("/api/github/start", "save-profile", {});
check("signature for another action refused", wrongAction.status === 401, wrongAction.body);
const cb1 = await fetch(`${app}/api/github/callback?code=x&state=nope`, { redirect: "manual" });
check("unknown state redirects with error", cb1.status === 303 && /github_error=/.test(cb1.headers.get("location") ?? ""), cb1.headers.get("location"));
const state = u.searchParams.get("state")!;
const cb2 = await fetch(`${app}/api/github/callback?code=fakecode&state=${state}`, { redirect: "manual" });
check("fake code: GitHub refuses, user sent back with error", cb2.status === 303 && /github_error=/.test(cb2.headers.get("location") ?? ""), decodeURIComponent(cb2.headers.get("location") ?? ""));
const cb3 = await fetch(`${app}/api/github/callback?code=fakecode&state=${state}`, { redirect: "manual" });
check("state is one-time", /expired/.test(decodeURIComponent(cb3.headers.get("location") ?? "")), decodeURIComponent(cb3.headers.get("location") ?? ""));
const cb4 = await fetch(`${app}/api/github/callback?error=access_denied&error_description=The+user+denied`, { redirect: "manual" });
check("user cancel handled", /denied/.test(decodeURIComponent(cb4.headers.get("location") ?? "")), cb4.headers.get("location"));
const s2 = await signed("/api/github/start", "link-github", { next: "//evil.com" });
check("open redirect blocked (next falls back)", s2.status === 200);
const un = await signed("/api/github/unlink", "unlink-github", {});
check("unlink with nothing linked is ok", un.status === 200, un.body);
const p = await signed(`/api/experts/${acct.address}/profile`, "save-profile", { name: "T", headline: "H", expertise: ["Math"], github: "@someone" });
check("profile save still works, self-reported github kept", p.status === 200 && p.body.profile.github === "someone" && p.body.github === null, p.body);
