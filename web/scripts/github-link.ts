// API test of the GitHub verification flow, without a real GitHub sign-in.
// The final step (GitHub returns a real code) is simulated by seeding a verified account into the
// local D1 database that `next dev` uses (through wrangler), so it needs no GitHub account:
//   GITHUB_CLIENT_ID=Ov23testclientid GITHUB_CLIENT_SECRET=x pnpm exec next dev --port 3005
//   node --no-warnings scripts/github-link.ts http://localhost:3005 --seed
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
const profile = { name: "Test Expert", headline: "Tester", expertise: ["Math"] };
const loc = (r: Response) => decodeURIComponent((r.headers.get("location") ?? "").replace(/\+/g, " "));
function seed(id: number, login: string) {
  const ticket = Array.from({ length: 32 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
  const value = JSON.stringify({
    link: { login, id, name: null, avatarUrl: "", profileUrl: `https://github.com/${login}`, accountCreatedAt: "2015-01-01T00:00:00Z", publicRepos: 1, followers: 2, verifiedAt: Date.now() },
    exp: Date.now() + 60_000,
  });
  const sql = `INSERT INTO kv (key, value) VALUES ('ghpending:${ticket}', '${value.replace(/'/g, "''")}')`;
  execFileSync("npx", ["wrangler", "d1", "execute", "kalibra-db", "--local", "--command", sql], { stdio: "ignore" });
  return `kalibra_gh=${ticket}`;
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

const start = await fetch(`${app}/api/github/start?next=${encodeURIComponent("/profile?next=/explore")}`, { redirect: "manual" });
const auth = new URL(start.headers.get("location") ?? "http://x");
const state = auth.searchParams.get("state") ?? "";
const stateCookie = start.headers.get("set-cookie") ?? "";
check(
  "start is a plain GET that redirects to GitHub, no signature",
  start.status === 303 && auth.host === "github.com" && auth.searchParams.get("redirect_uri") === `${app}/api/github/callback`,
);
check("start pins the state to the browser with an HttpOnly cookie", stateCookie.includes(`kalibra_gh_state=${state}`) && /HttpOnly/i.test(stateCookie));

const evil = await fetch(`${app}/api/github/start?next=${encodeURIComponent("//evil.com")}`, { redirect: "manual" });
const evilState = new URL(evil.headers.get("location") ?? "http://x").searchParams.get("state") ?? "";
const evilBack = await fetch(`${app}/api/github/callback?state=${evilState}&code=x`, {
  redirect: "manual",
  headers: { cookie: `kalibra_gh_state=${evilState}` },
});
check("open redirect blocked: error sends the user to /profile", loc(evilBack).startsWith(`${app}/profile?`), loc(evilBack));

const noCookie = await fetch(`${app}/api/github/callback?code=x&state=${state}`, { redirect: "manual" });
check("callback from another browser (no state cookie) refused", /another browser/.test(loc(noCookie)), loc(noCookie));
const reused = await fetch(`${app}/api/github/callback?code=x&state=${state}`, { redirect: "manual", headers: { cookie: `kalibra_gh_state=${state}` } });
check("state is one-time", /expired/.test(loc(reused)), loc(reused));

const s2 = new URL((await fetch(`${app}/api/github/start`, { redirect: "manual" })).headers.get("location") ?? "http://x").searchParams.get("state") ?? "";
const fake = await fetch(`${app}/api/github/callback?code=fakecode&state=${s2}`, { redirect: "manual", headers: { cookie: `kalibra_gh_state=${s2}` } });
check("fake code: GitHub refuses, user sent back with an error", /github_error=/.test(loc(fake)) && !/github=verified/.test(loc(fake)), loc(fake));
const cancel = await fetch(`${app}/api/github/callback?error=access_denied&error_description=The+user+denied`, { redirect: "manual" });
check("cancel on GitHub handled", /denied/.test(loc(cancel)), loc(cancel));

const none = await (await fetch(`${app}/api/github/pending`)).json();
check("no pending account without a ticket cookie", none.pending === null, none);

const saved = await alice.post(`/api/experts/${alice.address}/profile`, "save-profile", { ...profile, github: "someone-else" });
check("profile save ignores a typed GitHub username", saved.status === 200 && saved.body.profile.github === "" && saved.body.github === null, saved.body);

if (!canSeed) {
  console.log("\nSkipping the attach tests: pass --seed to seed a verified account into the local D1.");
} else {
  const ticket = seed(4242, "octo-test");
  const pend = await (await fetch(`${app}/api/github/pending`, { headers: { cookie: ticket } })).json();
  check("pending account visible to the browser holding the ticket", pend.pending?.login === "octo-test", pend);

  const bad = await alice.post(`/api/experts/${alice.address}/profile`, "save-profile", { ...profile, name: "" }, ticket);
  check("invalid profile save does not consume the ticket", bad.status === 400 && (await (await fetch(`${app}/api/github/pending`, { headers: { cookie: ticket } })).json()).pending !== null);

  const att = await alice.post(`/api/experts/${alice.address}/profile`, "save-profile", profile, ticket);
  check("signed profile save attaches the GitHub account", att.status === 200 && att.body.profile.github === "octo-test" && att.body.github?.id === 4242, att.body);
  check("ticket cookie cleared after attaching", /kalibra_gh=;/.test(att.setCookie), att.setCookie);
  const again = await bob.post(`/api/experts/${bob.address}/profile`, "save-profile", profile, ticket);
  check("ticket is one-time: another wallet cannot reuse it", again.status === 200 && again.body.github === null, again.body);

  const moved = await bob.post(`/api/experts/${bob.address}/profile`, "save-profile", profile, seed(4242, "octo-test"));
  const aliceNow = await (await fetch(`${app}/api/experts/${alice.address}/profile`)).json();
  check("one GitHub account per wallet: linking it to bob removes it from alice", moved.body.github?.id === 4242 && aliceNow.github === null && aliceNow.profile.github === "", aliceNow);

  const un = await bob.post("/api/github/unlink", "unlink-github", {});
  const bobNow = await (await fetch(`${app}/api/experts/${bob.address}/profile`)).json();
  check("signed unlink removes the account", un.status === 200 && bobNow.github === null && bobNow.profile.github === "", bobNow);
}

console.log(failures === 0 ? "\nALL PASSED" : `\n${failures} FAILED`);
process.exit(failures ? 1 : 0);
