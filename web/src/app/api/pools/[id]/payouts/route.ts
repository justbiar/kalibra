import type { NextRequest } from "next/server";
import { isAddress } from "viem";
import { handle, parsePoolId } from "@/server/chain";
import { payoutFor } from "@/server/settle";

/** Public leaf lists of every epoch, plus the caller's proof against the root that is final on chain. */
export function GET(req: NextRequest, ctx: RouteContext<"/api/pools/[id]/payouts">) {
  return handle(async () => {
    const { id } = await ctx.params;
    parsePoolId(id);
    const address = req.nextUrl.searchParams.get("address");
    return payoutFor(id, address && isAddress(address) ? address : undefined);
  });
}
