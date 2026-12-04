import type { NextRequest } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { handle, HttpError, requireSignature } from "@/server/chain";
import { db, type ExpertProfile } from "@/server/store";
import { attachPendingGithub, getGithubLink, githubConfigured, TICKET_COOKIE } from "@/server/github";

/** An expert's profile is reused across every pool they apply to. `github` is the verified link, if any. */
export function GET(_req: NextRequest, ctx: RouteContext<"/api/experts/[address]/profile">) {
  return handle(async () => {
    const { address } = await ctx.params;
    if (!isAddress(address)) throw new HttpError(400, "Bad address");
    const [profile, github] = await Promise.all([db.getProfile(address), getGithubLink(address)]);
    return { profile, github, githubAvailable: githubConfigured() };
  });
}

type ProfilePayload = Omit<ExpertProfile, "updatedAt" | "github">;

/**
 * Signed profile save. It also attaches a GitHub account this browser verified (ticket cookie),
 * so connecting GitHub costs no extra wallet signature.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/experts/[address]/profile">) {
  let attached = false;
  const res = await handle(async () => {
    const { address } = await ctx.params;
    const { account, ts, signature, payload } = (await req.json()) as {
      account: Address;
      ts: number;
      signature: Hex;
      payload: ProfilePayload;
    };
    if (!isAddress(address) || account.toLowerCase() !== address.toLowerCase()) throw new HttpError(403, "You can only edit your own profile");
    // Profiles are not tied to a pool; "0" is the pool field of the signed message.
    await requireSignature({ action: "save-profile", poolId: "0", payload, ts, account, signature });

    const text = (v: unknown, max: number, name: string, required: boolean) => {
      if (typeof v !== "string" || v.length > max || (required && !v.trim())) throw new HttpError(400, `Bad ${name}`);
      return v.trim();
    };
    if (!Array.isArray(payload.expertise) || payload.expertise.length === 0 || payload.expertise.length > 8) {
      throw new HttpError(400, "Pick 1 to 8 areas of expertise");
    }
    const name = text(payload.name, 80, "name", true);
    const headline = text(payload.headline, 140, "headline", true);
    const expertise = payload.expertise.map((e) => text(e, 40, "expertise", true));

    // Valid save: attach the GitHub account this browser verified, if any.
    const fresh = await attachPendingGithub(address, req.cookies.get(TICKET_COOKIE)?.value);
    attached = Boolean(fresh);
    const verified = fresh ?? (await getGithubLink(address));
    // Only a verified GitHub account is shown; there is no self-reported username.
    const profile: ExpertProfile = { name, headline, expertise, github: verified?.login ?? "", updatedAt: Date.now() };
    await db.setProfile(address, profile);
    return { profile, github: verified };
  });
  if (attached) res.headers.append("set-cookie", `${TICKET_COOKIE}=; Path=/api; Max-Age=0; HttpOnly; SameSite=Lax`);
  return res;
}
