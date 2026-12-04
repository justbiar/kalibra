import type { NextRequest } from "next/server";
import type { Address, Hex } from "viem";
import { handle, HttpError, parsePoolId, readPool, readStake, requireSignature } from "@/server/chain";
import { db } from "@/server/store";
import type { Choice } from "@/lib/signing";
import { accessOf } from "@/lib/access";
import { accessError } from "@/server/access";

type AnswersPayload = { answers: Record<string, { choice: Choice; activeMs: number }> };

/** An expert submits a batch of answers, signed once by their wallet. Requires a stake in the pool. */
export function POST(req: NextRequest, ctx: RouteContext<"/api/pools/[id]/answers">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const poolId = parsePoolId(id);
    const { account, ts, signature, payload } = (await req.json()) as {
      account: Address;
      ts: number;
      signature: Hex;
      payload: AnswersPayload;
    };

    await requireSignature({ action: "submit-answers", poolId: id, payload, ts, account, signature });
    const [pool, stake, meta] = await Promise.all([readPool(poolId), readStake(poolId, account), db.getMeta(id)]);
    if (!meta) throw new HttpError(404, "No tasks in this pool");
    const denied = await accessError(accessOf(meta.listing), account);
    if (denied) throw new HttpError(403, denied);
    if (stake === 0n) throw new HttpError(403, "Stake in the pool first");
    if (BigInt(Math.floor(Date.now() / 1000)) >= pool.endTime || pool.closed) throw new HttpError(409, "Pool has ended");

    const taskIds = new Set(meta.tasks.map((t) => t.id));
    const existing = await db.getAnswers(id, account);
    let accepted = 0;
    for (const [taskId, a] of Object.entries(payload.answers ?? {})) {
      if (!taskIds.has(taskId)) throw new HttpError(400, `Unknown task ${taskId}`);
      if (a.choice !== "A" && a.choice !== "B") throw new HttpError(400, `Bad choice for ${taskId}`);
      if (existing[taskId]?.epoch !== undefined) continue; // already settled, cannot be changed
      existing[taskId] = {
        choice: a.choice,
        activeMs: Math.max(0, Math.min(Number(a.activeMs) || 0, 60 * 60 * 1000)),
        at: Date.now(),
      };
      accepted++;
    }
    await db.setAnswers(id, account, existing);
    await db.addExpert(id, account);
    return { ok: true, accepted };
  });
}
