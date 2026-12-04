import "server-only";
import { keccak256, toHex } from "viem";
import { HttpError } from "./chain";
import { db, kv } from "./store";

/**
 * GitHub account verification for expert profiles (OAuth App, web flow).
 *
 *  1. The expert signs a "link-github" message with their wallet; the server stores a one-time
 *     state bound to that wallet and sends the browser to GitHub's consent page.
 *  2. GitHub redirects back with a code; the server exchanges it for a token, reads the public
 *     profile once and stores the verified login against the wallet. The token is not kept.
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
};

type PendingState = { address: string; next: string; exp: number };

const STATE_TTL_MS = 10 * 60 * 1000;
const key = {
  link: (a: string) => `expert:${a.toLowerCase()}:github`,
  owner: (id: number) => `github:${id}:owner`,
  state: (s: string) => `ghstate:${s}`,
  usedSig: (sig: string) => `ghsig:${keccak256(sig as `0x${string}`)}`,
};

export const githubConfigured = () => Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);

export const getGithubLink = (address: string) => kv.get<GithubLink>(key.link(address));

const callbackUrl = (origin: string) => `${origin}/api/github/callback`;

/** Only same-site paths survive the round trip through GitHub. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && next.length <= 200 ? next : "/profile";
}

/** Returns GitHub's authorize URL for a wallet that just signed a "link-github" message. */
export async function startGithubLink(address: string, signature: string, next: unknown, origin: string): Promise<string> {
  if (!githubConfigured()) throw new HttpError(503, "GitHub verification is not set up on this deployment yet");
  // A signed request starts one link only, so a copied request cannot bind someone else's GitHub.
  if (await kv.get(key.usedSig(signature))) throw new HttpError(409, "This signature was already used, sign again");
  await kv.set(key.usedSig(signature), Date.now());

  const state = toHex(crypto.getRandomValues(new Uint8Array(16))).slice(2);
  await kv.set<PendingState>(key.state(state), { address: address.toLowerCase(), next: safeNext(next), exp: Date.now() + STATE_TTL_MS });

  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", process.env.GITHUB_CLIENT_ID!);
  url.searchParams.set("redirect_uri", callbackUrl(origin));
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", "true");
  // No scope: the public profile is all we read.
  return url.toString();
}

/** Completes the OAuth round trip. Returns where to send the browser next. */
export async function finishGithubLink(code: string, state: string, origin: string): Promise<{ next: string; link: GithubLink }> {
  if (!githubConfigured()) throw new HttpError(503, "GitHub verification is not set up on this deployment yet");
  const pending = state ? await kv.get<PendingState>(key.state(state)) : null;
  if (pending) await kv.set(key.state(state), null); // one-time
  if (!pending || pending.exp < Date.now()) throw new HttpError(400, "This GitHub link expired. Start again from your profile.");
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
  const address = pending.address;

  // One GitHub account, one wallet: drop the link from a wallet that held it before.
  const prevOwner = await kv.get<string>(key.owner(u.id));
  if (prevOwner && prevOwner !== address) await kv.set(key.link(prevOwner), null);
  // And this wallet's previous GitHub account, if it was a different one, is free again.
  const prevLink = await getGithubLink(address);
  if (prevLink && prevLink.id !== u.id) await kv.set(key.owner(prevLink.id), null);

  await kv.set(key.owner(u.id), address);
  await kv.set(key.link(address), link);

  const profile = await db.getProfile(address);
  if (profile && profile.github !== u.login) await db.setProfile(address, { ...profile, github: u.login });
  return { next: pending.next, link };
}

export async function unlinkGithub(address: string) {
  const link = await getGithubLink(address);
  if (!link) return;
  await kv.set(key.link(address), null);
  if ((await kv.get<string>(key.owner(link.id))) === address.toLowerCase()) await kv.set(key.owner(link.id), null);
  const profile = await db.getProfile(address);
  if (profile && profile.github === link.login) await db.setProfile(address, { ...profile, github: "" });
}
