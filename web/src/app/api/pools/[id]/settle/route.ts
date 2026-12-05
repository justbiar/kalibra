import type { NextRequest } from "next/server";
import type { Address, Hex } from "viem";
import { handle, HttpError, parsePoolId, readPool, readStake, requireSignature } from "@/server/chain";
import { settleEpoch } from "@/server/settle";

export const maxDuration = 60;

/**
 * Close the current epoch: record check answers on chain, slash experts the contract's rule allows, and post the new cumulative root.
 * Triggered by the pool's company, by any expert with a stake in the pool (so pay never waits on the company),
 * or by an operator cron with OPERATOR_API_SECRET. Settling always applies the same rules to everyone's open answers.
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
      const [pool, stake] = await Promise.all([readPool(poolId), readStake(poolId, account)]);
      if (pool.company.toLowerCase() !== account.toLowerCase() && stake === 0n) {
        throw new HttpError(403, "Only the pool's company or an expert with a stake in it can settle");
      }
    }
    return settleEpoch(id);
  });
}
