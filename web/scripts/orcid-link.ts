// API test of the ORCID verification flow, without a real ORCID sign-in.
// The final step (ORCID returns a real code) is simulated by seeding a verified iD into the
// local D1 database that `next dev` uses (through wrangler), so it needs no ORCID account:
//   ORCID_CLIENT_ID=APP-TESTCLIENT ORCID_CLIENT_SECRET=x pnpm exec next dev --port 3005
//   node --no-warnings scripts/orcid-link.ts http://localhost:3005 --seed
import { execFileSync } from "node:child_process";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { actionMessage, type SignedAction } from "../src/lib/signing.ts";

const app = process.argv[2] ?? "http://localhost:3005";
const canSeed = process.argv[3] === "--seed";
let failures = 0;
const check = (n: string, c: boolean, x?: unknown) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${n}`, x === undefined ? "" : JSON.stringify(x));
  if (!c) failures++;
};

function wallet() {
  const acct = privateKeyToAccount(generatePrivateKey());
  return {
    address: acct.address,
    async post(path: string, action: SignedAction, payload: object, cookie = "") {
      const ts = Date.now();
      const signature = await acct.signMessage({ message: actionMessage(action, "0", payload, ts) });
      const r = await fetch(app + path, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ account: acct.address, ts, signature, payload }),
      });
      return { status: r.status, body: await r.json(), setCookie: r.headers.get("set-cookie") ?? "" };
    },
  };
}
const profile = { name: "Test Researcher", headline: "Biologist", expertise: ["Medicine"] };
const loc = (r: Response) => decodeURIComponent((r.headers.get("location") ?? "").replace(/\+/g, " "));
function seed(orcid: string) {
  const ticket = Array.from({ length: 32 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
  const value = JSON.stringify({
    link: { orcid, name: "Test Researcher", profileUrl: `https://orcid.org/${orcid}`, works: 7, verifiedAt: Date.now() },
    exp: Date.now() + 60_000,
  });
  const sql = `INSERT INTO kv (key, value) VALUES ('orcidpending:${ticket}', '${value.replace(/'/g, "''")}')`;
  execFileSync("npx", ["wrangler", "d1", "execute", "kalibra-db", "--local", "--command", sql], { stdio: "ignore" });
  return `kalibra_orcid=${ticket}`;
}

for (let i = 0; i < 60; i++) {
  try {
    await fetch(app);
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const alice = wallet();
const bob = wallet();

const start = await fetch(`${app}/api/orcid/start?next=${encodeURIComponent("/profile")}`, { redirect: "manual" });
const auth = new URL(start.headers.get("location") ?? "http://x");
const state = auth.searchParams.get("state") ?? "";
const stateCookie = start.headers.get("set-cookie") ?? "";
check(
  "start redirects to ORCID with the /authenticate scope and our callback",
  start.status === 303 &&
    auth.host === "orcid.org" &&
    auth.searchParams.get("scope") === "/authenticate" &&
    auth.searchParams.get("response_type") === "code" &&
    auth.searchParams.get("redirect_uri") === `${app}/api/orcid/callback`,
  auth.toString(),
);
check("start pins the state with an HttpOnly cookie", stateCookie.includes(`kalibra_orcid_state=${state}`) && /HttpOnly/i.test(stateCookie));

const evil = await fetch(`${app}/api/orcid/start?next=${encodeURIComponent("//evil.com")}`, { redirect: "manual" });
const evilState = new URL(evil.headers.get("location") ?? "http://x").searchParams.get("state") ?? "";
const evilBack = await fetch(`${app}/api/orcid/callback?state=${evilState}&code=x`, { redirect: "manual", headers: { cookie: `kalibra_orcid_state=${evilState}` } });
check("open redirect blocked", loc(evilBack).startsWith(`${app}/profile?`), loc(evilBack));

const noCookie = await fetch(`${app}/api/orcid/callback?code=x&state=${state}`, { redirect: "manual" });
check("callback from another browser refused", /another browser/.test(loc(noCookie)), loc(noCookie));
const reused = await fetch(`${app}/api/orcid/callback?code=x&state=${state}`, { redirect: "manual", headers: { cookie: `kalibra_orcid_state=${state}` } });
check("state is one-time", /expired/.test(loc(reused)), loc(reused));

const s2 = new URL((await fetch(`${app}/api/orcid/start`, { redirect: "manual" })).headers.get("location") ?? "http://x").searchParams.get("state") ?? "";
const fake = await fetch(`${app}/api/orcid/callback?code=fakecode&state=${s2}`, { redirect: "manual", headers: { cookie: `kalibra_orcid_state=${s2}` } });
check("fake code: ORCID refuses, user sent back with an error", /orcid_error=/.test(loc(fake)) && !/orcid=verified/.test(loc(fake)), loc(fake));
const cancel = await fetch(`${app}/api/orcid/callback?error=access_denied&error_description=User+denied+access`, { redirect: "manual" });
check("cancel on ORCID handled", /denied/.test(loc(cancel)), loc(cancel));

const none = await (await fetch(`${app}/api/orcid/pending`)).json();
check("no pending iD without a ticket cookie", none.pending === null, none);

if (!canSeed) {
  console.log("\nSkipping the attach tests: pass --seed to seed a verified iD into the local D1.");
} else {
  const id = "0000-0002-1825-0097";
  const ticket = seed(id);
  const pend = await (await fetch(`${app}/api/orcid/pending`, { headers: { cookie: ticket } })).json();
  check("pending iD visible to the browser holding the ticket", pend.pending?.orcid === id, pend);

  const att = await alice.post(`/api/experts/${alice.address}/profile`, "save-profile", profile, ticket);
  check("signed profile save attaches the ORCID iD", att.status === 200 && att.body.orcid?.orcid === id, att.body);
  check("ticket cookie cleared after attaching", /kalibra_orcid=;/.test(att.setCookie), att.setCookie);
  const got = await (await fetch(`${app}/api/experts/${alice.address}/profile`)).json();
  check("profile GET returns the iD and orcidAvailable", got.orcid?.orcid === id && got.orcidAvailable === true, got);
  const again = await bob.post(`/api/experts/${bob.address}/profile`, "save-profile", profile, ticket);
  check("ticket is one-time", again.status === 200 && again.body.orcid === null, again.body);

  await bob.post(`/api/experts/${bob.address}/profile`, "save-profile", profile, seed(id));
  const aliceNow = await (await fetch(`${app}/api/experts/${alice.address}/profile`)).json();
  check("one iD per wallet: linking it to bob removes it from alice", aliceNow.orcid === null, aliceNow);

  const un = await bob.post("/api/orcid/unlink", "unlink-orcid", {});
  const bobNow = await (await fetch(`${app}/api/experts/${bob.address}/profile`)).json();
  check("signed unlink removes the iD", un.status === 200 && bobNow.orcid === null, bobNow);
}

console.log(failures === 0 ? "\nALL PASSED" : `\n${failures} FAILED`);
process.exit(failures ? 1 : 0);
