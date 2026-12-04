import type { NextRequest } from "next/server";
import type { Address, Hex } from "viem";
import { handle, HttpError, parsePoolId, readPool, requireSignature } from "@/server/chain";
import { settleEpoch } from "@/server/settle";

export const maxDuration = 60;

/**
 * Close the current epoch: slash honeypot failures and post the new cumulative root.
 * Triggered by the pool's company (wallet signature) or by an operator cron with OPERATOR_API_SECRET.
 * The posted root stays vetoable by the company for the pool's challenge window.
 */
export function POST(req: NextRequest, ctx: RouteContext<"/api/pools/[id]/settle">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const poolId = parsePoolId(id);

    const secret = process.env.OPERATOR_API_SECRET;
    const bearer = req.headers.get("authorization")?.replace(/^Bearer /, "");
    if (!(secret && bearer === secret)) {
      const { account, ts, signature } = (await req.json()) as { account: Address; ts: number; signature: Hex };
      await requireSignature({ action: "settle", poolId: id, payload: {}, ts, account, signature });
      const pool = await readPool(poolId);
      if (pool.company.toLowerCase() !== account.toLowerCase()) {
        throw new HttpError(403, "Only the pool's company or the operator can settle");
      }
    }
    return settleEpoch(id);
  });
}
