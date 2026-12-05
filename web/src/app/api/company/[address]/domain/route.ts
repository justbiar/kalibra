import type { NextRequest } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { handle, HttpError, requireSignature } from "@/server/chain";
import { db } from "@/server/store";
import { checkDomain, normalizeDomain, verifyLine } from "@/server/domain";

/** The company's verified domain, if any, and the line it must publish to verify one. */
export function GET(_req: NextRequest, ctx: RouteContext<"/api/company/[address]/domain">) {
  return handle(async () => {
    const { address } = await ctx.params;
    if (!isAddress(address)) throw new HttpError(400, "Bad address");
    return { verified: (await db.getCompanyDomain(address)) ?? null, line: verifyLine(address) };
  });
}

/** Signed request to verify a domain: the server looks for the DNS TXT record or the .well-known file. */
export function POST(req: NextRequest, ctx: RouteContext<"/api/company/[address]/domain">) {
  return handle(async () => {
    const { address } = await ctx.params;
    const { account, ts, signature, payload } = (await req.json()) as {
      account: Address;
      ts: number;
      signature: Hex;
      payload: { domain: string };
    };
    if (!isAddress(address) || account.toLowerCase() !== address.toLowerCase()) throw new HttpError(403, "You can only verify your own wallet");
    // Not tied to a pool; "0" is the pool field of the signed message.
    await requireSignature({ action: "verify-domain", poolId: "0", payload, ts, account, signature });
    const domain = normalizeDomain(String(payload?.domain ?? ""));
    const method = await checkDomain(domain, address, req.nextUrl.host);
    if (!method) {
      throw new HttpError(
        422,
        `No proof found on ${domain}. Add the TXT record ${verifyLine(address)} (DNS can take a few minutes) or serve it at https://${domain}/.well-known/kalibra.txt`,
      );
    }
    const verified = { domain, method, verifiedAt: Date.now() };
    await db.setCompanyDomain(address, verified);
    return { verified };
  });
}
