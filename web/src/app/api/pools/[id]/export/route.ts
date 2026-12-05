import type { NextRequest } from "next/server";
import type { Address, Hex } from "viem";
import { handle, HttpError, parsePoolId, readPool, requireSignature } from "@/server/chain";
import { db } from "@/server/store";
import { answerPay } from "@/server/settle";

/**
 * The pool's company downloads every answer in its pool: the labeled data it paid for, and the inputs of each
 * payout. With these rows the company can recompute every published leaf before the veto window ends.
 * Only the wallet that funded the pool can read them.
 */
export function POST(req: NextRequest, ctx: RouteContext<"/api/pools/[id]/export">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const poolId = parsePoolId(id);
    const { account, ts, signature } = (await req.json()) as { account: Address; ts: number; signature: Hex };
    await requireSignature({ action: "export-answers", poolId: id, payload: {}, ts, account, signature });

    const [pool, meta] = await Promise.all([readPool(poolId), db.getMeta(id)]);
    if (pool.company.toLowerCase() !== account.toLowerCase()) throw new HttpError(403, "Only the pool's company can export its answers");
    if (!meta) throw new HttpError(404, "No tasks uploaded for this pool");

    const rate = BigInt(meta.ratePerTask);
    const hourly = meta.payMode === "hour";
    const rows = [];
    for (const expert of await db.getExperts(id)) {
      for (const [taskId, a] of Object.entries(await db.getAnswers(id, expert))) {
        const gold = meta.honeypots[taskId];
        rows.push({
          expert,
          taskId,
          choice: a.choice,
          check: !!gold,
          correct: gold ? gold === a.choice : null,
          activeMs: a.activeMs,
          claimedMs: a.claimedMs ?? a.activeMs,
          answeredAt: a.at,
          fromBlock: a.blocks?.from ?? null,
          toBlock: a.blocks?.to ?? null,
          epoch: a.epoch ?? null,
          paid: a.paid ?? null,
          reason: a.reason ?? null,
          earned: a.paid ? answerPay(rate, hourly, a.activeMs).toString() : "0",
          signedRoot: a.signed?.root ?? null,
          signature: a.signed?.signature ?? null,
        });
      }
    }
    rows.sort((x, y) => x.answeredAt - y.answeredAt);

    return {
      poolId: id,
      payMode: meta.payMode ?? "task",
      ratePerTask: meta.ratePerTask,
      tasks: meta.tasks.map((t) => ({ id: t.id, prompt: t.prompt, a: t.a, b: t.b, gold: meta.honeypots[t.id] ?? null })),
      answers: rows,
      exportedAt: Date.now(),
    };
  });
}
