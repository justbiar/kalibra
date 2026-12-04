import "server-only";
import { toHex } from "viem";
import { HttpError } from "./chain";
import { kv } from "./store";

/**
 * ORCID iD verification for expert profiles (ORCID Public API, OAuth "/authenticate" scope).
 *
 * Same shape as the GitHub flow (server/github.ts):
 *  1. "Connect ORCID" is a plain link: a one-time state is stored, pinned to the browser with a
 *     cookie, and the browser goes to ORCID's sign-in page. No wallet popup.
 *  2. ORCID redirects back with a code; the server exchanges it, which returns the ORCID iD and the
 *     public name. It also counts the public works on the record once. The token is not kept.
 *  3. The next signed profile save attaches the parked iD to the signing wallet.
 *
 * One ORCID iD is linked to at most one wallet: linking it elsewhere moves the link.
 * Needs ORCID_CLIENT_ID and ORCID_CLIENT_SECRET (Worker secrets); without them it answers 503.
 * The Public API is licensed for non-commercial use; a commercial launch needs ORCID's Member API.
 */

export type OrcidLink = {
  orcid: string; // 0000-0002-1825-0097
  name: string | null;
  profileUrl: string;
  works: number | null; // public works on the record, null when it could not be read
  verifiedAt: number;
  simulated?: boolean; // demo site only: no ORCID sign-in happened
};

type PendingState = { next: string; exp: number };
type PendingLink = { link: OrcidLink; exp: number };

export const ORCID_STATE_COOKIE = "kalibra_orcid_state";
export const ORCID_TICKET_COOKIE = "kalibra_orcid";
export const ORCID_STATE_TTL_S = 10 * 60;
export const ORCID_TICKET_TTL_S = 30 * 60;

const ORCID = "https://orcid.org";
const PUB_API = "https://pub.orcid.org/v3.0";

const key = {
  link: (a: string) => `expert:${a.toLowerCase()}:orcid`,
  owner: (id: string) => `orcid:${id}:owner`,
  state: (s: string) => `orcidstate:${s}`,
  pending: (t: string) => `orcidpending:${t}`,
};

const random = () => toHex(crypto.getRandomValues(new Uint8Array(16))).slice(2);
const isToken = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);
const isOrcid = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(v);

export const orcidConfigured = () => Boolean(process.env.ORCID_CLIENT_ID && process.env.ORCID_CLIENT_SECRET);

export const getOrcidLink = (address: string) => kv.get<OrcidLink>(key.link(address));

const callbackUrl = (origin: string) => `${origin}/api/orcid/callback`;

const safeNext = (next: unknown) =>
  typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && next.length <= 200 ? next : "/profile";

/** Returns ORCID's authorize URL and the state to pin to this browser. */
export async function startOrcidLink(next: unknown, origin: string): Promise<{ url: string; state: string }> {
  if (!orcidConfigured()) throw new HttpError(503, "ORCID verification is not set up on this deployment yet");
  const state = random();
  await kv.set<PendingState>(key.state(state), { next: safeNext(next), exp: Date.now() + ORCID_STATE_TTL_S * 1000 });

  const url = new URL(`${ORCID}/oauth/authorize`);
  url.searchParams.set("client_id", process.env.ORCID_CLIENT_ID!);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "/authenticate"); // proves the iD; reads nothing private
  url.searchParams.set("redirect_uri", callbackUrl(origin));
  url.searchParams.set("state", state);
  return { url: url.toString(), state };
}

/** Counts the public works on a record. Best effort: null when ORCID does not answer. */
async function countWorks(orcid: string, token: string): Promise<number | null> {
  try {
    const r = await fetch(`${PUB_API}/${orcid}/works`, {
      headers: { accept: "application/json", authorization: `Bearer ${token}` },
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { group?: unknown[] };
    return Array.isArray(j.group) ? j.group.length : null;
  } catch {
    return null;
  }
}

/** Completes the OAuth round trip and parks the verified iD under a new ticket. */
export async function finishOrcidLink(
  code: string,
  state: string,
  cookieState: string | undefined,
  origin: string,
): Promise<{ next: string; ticket: string; link: OrcidLink }> {
  if (!orcidConfigured()) throw new HttpError(503, "ORCID verification is not set up on this deployment yet");
  const pending = isToken(state) ? await kv.get<PendingState>(key.state(state)) : null;
  if (pending) await kv.set(key.state(state), null); // one-time
  if (!pending || pending.exp < Date.now()) throw new HttpError(400, "This ORCID link expired. Start again from your profile.");
  // The state must come back to the browser that started it (stops login CSRF).
  if (cookieState !== state) throw new HttpError(400, "This ORCID sign-in was started in another browser. Start again from your profile.");
  if (!code) throw new HttpError(400, "ORCID did not return a code");

  const tokenRes = await fetch(`${ORCID}/oauth/token`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.ORCID_CLIENT_ID!,
      client_secret: process.env.ORCID_CLIENT_SECRET!,
      grant_type: "authorization_code",
      code,
      redirect_uri: callbackUrl(origin),
    }),
  });
  const token = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    orcid?: string;
    name?: string;
    error_description?: string;
  };
  if (!token.access_token || !isOrcid(token.orcid)) throw new HttpError(502, token.error_description || "ORCID refused the sign-in");

  const link: OrcidLink = {
    orcid: token.orcid,
    name: token.name?.trim() || null,
    profileUrl: `${ORCID}/${token.orcid}`,
    works: await countWorks(token.orcid, token.access_token),
    verifiedAt: Date.now(),
  };
  const ticket = random();
  await kv.set<PendingLink>(key.pending(ticket), { link, exp: Date.now() + ORCID_TICKET_TTL_S * 1000 });
  return { next: pending.next, ticket, link };
}

/** The verified but not yet attached iD for a browser's ticket cookie. */
export async function getPendingOrcid(ticket: string | undefined): Promise<OrcidLink | null> {
  if (!isToken(ticket)) return null;
  const row = await kv.get<PendingLink>(key.pending(ticket));
  return row && row.exp > Date.now() ? row.link : null;
}

/** Attaches a parked iD to a wallet that just signed a profile save. Returns the link, or null. */
export async function attachPendingOrcid(address: string, ticket: string | undefined): Promise<OrcidLink | null> {
  const link = await getPendingOrcid(ticket);
  if (!link) return null;
  await kv.set(key.pending(ticket!), null); // one-time
  const addr = address.toLowerCase();

  // One ORCID iD, one wallet: drop the link from a wallet that held it before.
  const prevOwner = await kv.get<string>(key.owner(link.orcid));
  if (prevOwner && prevOwner !== addr) await kv.set(key.link(prevOwner), null);
  // And this wallet's previous iD, if it was a different one, is free again.
  const prevLink = await getOrcidLink(addr);
  if (prevLink && prevLink.orcid !== link.orcid) await kv.set(key.owner(prevLink.orcid), null);

  await kv.set(key.owner(link.orcid), addr);
  await kv.set(key.link(addr), link);
  return link;
}

/** Demo site only: a stand-in ORCID link so visitors can try ORCID-only projects without an iD. */
export async function linkSimulatedOrcid(address: string): Promise<OrcidLink> {
  const link: OrcidLink = {
    orcid: "0000-0000-0000-0000",
    name: "Demo researcher",
    profileUrl: "https://orcid.org",
    works: 0,
    verifiedAt: Date.now(),
    simulated: true,
  };
  await kv.set(key.link(address), link);
  return link;
}

export async function unlinkOrcid(address: string) {
  const link = await getOrcidLink(address);
  if (!link) return;
  await kv.set(key.link(address), null);
  if ((await kv.get<string>(key.owner(link.orcid))) === address.toLowerCase()) await kv.set(key.owner(link.orcid), null);
}
