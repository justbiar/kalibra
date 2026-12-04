import "server-only";
import { toHex } from "viem";
import { HttpError } from "./chain";
import { db, kv } from "./store";

/**
 * GitHub account verification for expert profiles (OAuth App, web flow).
 *
 *  1. "Connect GitHub" is a plain link: the server stores a one-time state, pins it to the browser
 *     with a cookie and sends the browser to GitHub's consent page. No wallet popup.
 *  2. GitHub redirects back with a code; the server exchanges it for a token, reads the public
 *     profile once and parks the verified account under a random ticket held in an HttpOnly cookie.
 *     The token is not kept.
 *  3. The next signed profile save attaches the parked account to the signing wallet. So the
 *     wallet signs once, and only the owner of the browser that did the GitHub sign-in can attach it.
 *
 * One GitHub account is linked to at most one wallet: linking it elsewhere moves the link.
 * Needs GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET (Worker secrets); without them it answers 503.
 */

export type GithubLink = {
  login: string;
  id: number;
  name: string | null;
  avatarUrl: string;
  profileUrl: string;
  accountCreatedAt: string;
  publicRepos: number;
  followers: number;
  verifiedAt: number;
  simulated?: boolean; // demo site only: no GitHub sign-in happened
};

type PendingState = { next: string; exp: number };
type PendingLink = { link: GithubLink; exp: number };

export const STATE_COOKIE = "kalibra_gh_state";
export const TICKET_COOKIE = "kalibra_gh";
export const STATE_TTL_S = 10 * 60;
export const TICKET_TTL_S = 30 * 60;

const key = {
  link: (a: string) => `expert:${a.toLowerCase()}:github`,
  owner: (id: number) => `github:${id}:owner`,
  state: (s: string) => `ghstate:${s}`,
  pending: (t: string) => `ghpending:${t}`,
};

const random = () => toHex(crypto.getRandomValues(new Uint8Array(16))).slice(2);
const isToken = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);

export const githubConfigured = () => Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);

export const getGithubLink = (address: string) => kv.get<GithubLink>(key.link(address));

const callbackUrl = (origin: string) => `${origin}/api/github/callback`;

/** Only same-site paths survive the round trip through GitHub. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && next.length <= 200 ? next : "/profile";
}

/** Returns GitHub's authorize URL and the state to pin to this browser. */
export async function startGithubLink(next: unknown, origin: string): Promise<{ url: string; state: string }> {
  if (!githubConfigured()) throw new HttpError(503, "GitHub verification is not set up on this deployment yet");
  const state = random();
  await kv.set<PendingState>(key.state(state), { next: safeNext(next), exp: Date.now() + STATE_TTL_S * 1000 });

  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", process.env.GITHUB_CLIENT_ID!);
  url.searchParams.set("redirect_uri", callbackUrl(origin));
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", "true");
  // No scope: the public profile is all we read.
  return { url: url.toString(), state };
}

/** Completes the OAuth round trip and parks the verified account under a new ticket. */
export async function finishGithubLink(
  code: string,
  state: string,
  cookieState: string | undefined,
  origin: string,
): Promise<{ next: string; ticket: string; link: GithubLink }> {
  if (!githubConfigured()) throw new HttpError(503, "GitHub verification is not set up on this deployment yet");
  const pending = isToken(state) ? await kv.get<PendingState>(key.state(state)) : null;
  if (pending) await kv.set(key.state(state), null); // one-time
  if (!pending || pending.exp < Date.now()) throw new HttpError(400, "This GitHub link expired. Start again from your profile.");
  // The state must come back to the browser that started it (stops login CSRF).
  if (cookieState !== state) throw new HttpError(400, "This GitHub sign-in was started in another browser. Start again from your profile.");
  if (!code) throw new HttpError(400, "GitHub did not return a code");

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: callbackUrl(origin),
    }),
  });
  const token = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!token.access_token) throw new HttpError(502, token.error_description || "GitHub refused the sign-in");

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      authorization: `Bearer ${token.access_token}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "Kalibra",
    },
  });
  if (!userRes.ok) throw new HttpError(502, `Could not read the GitHub profile (${userRes.status})`);
  const u = (await userRes.json()) as {
    login: string;
    id: number;
    name: string | null;
    avatar_url: string;
    html_url: string;
    created_at: string;
    public_repos: number;
    followers: number;
  };

  const link: GithubLink = {
    login: u.login,
    id: u.id,
    name: u.name,
    avatarUrl: u.avatar_url,
    profileUrl: u.html_url,
    accountCreatedAt: u.created_at,
    publicRepos: u.public_repos,
    followers: u.followers,
    verifiedAt: Date.now(),
  };
  const ticket = random();
  await kv.set<PendingLink>(key.pending(ticket), { link, exp: Date.now() + TICKET_TTL_S * 1000 });
  return { next: pending.next, ticket, link };
}

/** The verified but not yet attached account for a browser's ticket cookie. */
export async function getPendingGithub(ticket: string | undefined): Promise<GithubLink | null> {
  if (!isToken(ticket)) return null;
  const row = await kv.get<PendingLink>(key.pending(ticket));
  return row && row.exp > Date.now() ? row.link : null;
}

/** Attaches a parked account to a wallet that just signed a profile save. Returns the link, or null. */
export async function attachPendingGithub(address: string, ticket: string | undefined): Promise<GithubLink | null> {
  const link = await getPendingGithub(ticket);
  if (!link) return null;
  await kv.set(key.pending(ticket!), null); // one-time
  const addr = address.toLowerCase();

  // One GitHub account, one wallet: drop the link from a wallet that held it before.
  const prevOwner = await kv.get<string>(key.owner(link.id));
  if (prevOwner && prevOwner !== addr) {
    await kv.set(key.link(prevOwner), null);
    const p = await db.getProfile(prevOwner);
    if (p && p.github === link.login) await db.setProfile(prevOwner, { ...p, github: "" });
  }
  // And this wallet's previous GitHub account, if it was a different one, is free again.
  const prevLink = await getGithubLink(addr);
  if (prevLink && prevLink.id !== link.id) await kv.set(key.owner(prevLink.id), null);

  await kv.set(key.owner(link.id), addr);
  await kv.set(key.link(addr), link);
  return link;
}

/** Demo site only: a stand-in GitHub link so visitors can try GitHub-only projects without an account. */
export async function linkSimulatedGithub(address: string): Promise<GithubLink> {
  const tag = address.slice(2, 8).toLowerCase();
  const link: GithubLink = {
    login: `demo-${tag}`,
    id: 0,
    name: "Demo expert",
    avatarUrl: "",
    profileUrl: "https://github.com",
    accountCreatedAt: new Date().toISOString(),
    publicRepos: 0,
    followers: 0,
    verifiedAt: Date.now(),
    simulated: true,
  };
  await kv.set(key.link(address), link);
  const p = await db.getProfile(address);
  if (p) await db.setProfile(address, { ...p, github: link.login });
  return link;
}

export async function unlinkGithub(address: string) {
  const link = await getGithubLink(address);
  if (!link) return;
  await kv.set(key.link(address), null);
  if ((await kv.get<string>(key.owner(link.id))) === address.toLowerCase()) await kv.set(key.owner(link.id), null);
  const profile = await db.getProfile(address);
  if (profile && profile.github === link.login) await db.setProfile(address, { ...profile, github: "" });
}
