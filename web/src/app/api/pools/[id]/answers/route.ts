import type { NextRequest } from "next/server";
import type { Address, Hex } from "viem";
import { handle, HttpError, parsePoolId, readPool, readStake, requireSignature } from "@/server/chain";
import { db } from "@/server/store";
import { answersTree, taskKey, type Choice } from "@/lib/signing";
import { accessOf } from "@/lib/access";
import { accessError } from "@/server/access";

type Answers = Record<string, { choice: Choice; activeMs: number }>;

/**
 * An expert submits a batch of answers, signed once by their wallet. Requires a stake in the pool.
 * The signature covers the Merkle root of the batch; each stored answer keeps the root, signature and its proof,
 * which is exactly what KalibraPool.slash needs to prove a wrong honeypot answer on chain.
 */
export function POST(req: NextRequest, ctx: RouteContext<"/api/pools/[id]/answers">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const poolId = parsePoolId(id);
    const { account, ts, signature, payload, answers } = (await req.json()) as {
      account: Address;
      ts: number;
      signature: Hex;
      payload: { answersRoot: Hex };
      answers: Answers;
    };

    await requireSignature({ action: "submit-answers", poolId: id, payload: { answersRoot: payload?.answersRoot }, ts, account, signature });
    const [pool, stake, meta] = await Promise.all([readPool(poolId), readStake(poolId, account), db.getMeta(id)]);
    if (!meta) throw new HttpError(404, "No tasks in this pool");
    const denied = await accessError(accessOf(meta.listing), account);
    if (denied) throw new HttpError(403, denied);
    if (meta.quiz && !(await db.getQuizResult(id, account))?.passed) throw new HttpError(403, "Pass the qualification test first");
    if (stake === 0n) throw new HttpError(403, "Stake in the pool first");
    if (BigInt(Math.floor(Date.now() / 1000)) >= pool.endTime || pool.closed) throw new HttpError(409, "Pool has ended");

    const taskIds = new Set(meta.tasks.map((t) => t.id));
    const entries = Object.entries(answers ?? {});
    if (entries.length === 0) throw new HttpError(400, "No answers");
    for (const [taskId, a] of entries) {
      if (!taskIds.has(taskId)) throw new HttpError(400, `Unknown task ${taskId}`);
      if (a.choice !== "A" && a.choice !== "B") throw new HttpError(400, `Bad choice for ${taskId}`);
    }
    const tree = answersTree(answers);
    if (tree.root !== payload.answersRoot) throw new HttpError(400, "Answers do not match the signed root");
    const proofs = new Map<string, string[]>();
    for (const [i, [key]] of tree.entries()) proofs.set(key, tree.getProof(i));

    const existing = await db.getAnswers(id, account);
    let accepted = 0;
    for (const [taskId, a] of entries) {
      if (existing[taskId]?.epoch !== undefined) continue; // already settled, cannot be changed
      existing[taskId] = {
        choice: a.choice,
        activeMs: Math.max(0, Math.min(Number(a.activeMs) || 0, 60 * 60 * 1000)),
        at: Date.now(),
        signed: { root: tree.root as Hex, ts, signature, proof: proofs.get(taskKey(taskId))! as Hex[] },
      };
      accepted++;
    }
    await db.setAnswers(id, account, existing);
    await db.addExpert(id, account);
    return { ok: true, accepted };
  });
}
