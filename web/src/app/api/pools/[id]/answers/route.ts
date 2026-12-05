import type { NextRequest } from "next/server";
import type { Address, Hex } from "viem";
import { handle, HttpError, parsePoolId, publicClient, readPool, readStake, requireSignature } from "@/server/chain";
import { db } from "@/server/store";
import { answersTree, taskKey, type Choice } from "@/lib/signing";
import { accessOf } from "@/lib/access";
import { accessError } from "@/server/access";

type Answers = Record<string, { choice: Choice; activeMs: number }>;

/**
 * An expert submits a batch of answers, signed once by their wallet. Requires a stake in the pool.
 * The signature covers the Merkle root of the batch; each stored answer keeps the root, signature and its proof,
 * which is exactly what KalibraPool.recordChecks needs to put a check answer, right or wrong, on chain.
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
    const now = Date.now();
    const open = entries.filter(([taskId]) => existing[taskId]?.epoch === undefined); // settled answers cannot be changed
    const claimed = open.map(([, a]) => Math.max(0, Math.min(Number(a.activeMs) || 0, 60 * 60 * 1000)));

    // Active time is measured in the browser, so the server bounds it with its own clock: one batch cannot claim
    // more time than really passed since the expert opened the tasks or sent the previous batch. Over that, every
    // answer in the batch is cut by the same factor and keeps the browser's figure in claimedMs.
    const block = (await publicClient.getBlockNumber()).toString();
    const clock = (await db.getClock(id, account)) ?? { t: now, block };
    const windowMs = Math.max(0, now - clock.t);
    const total = claimed.reduce((s, x) => s + x, 0);
    const scale = total > windowMs ? windowMs / total : 1;

    open.forEach(([taskId, a], i) => {
      const activeMs = Math.floor(claimed[i] * scale);
      existing[taskId] = {
        choice: a.choice,
        activeMs,
        ...(activeMs < claimed[i] ? { claimedMs: claimed[i] } : {}),
        blocks: { from: clock.block, to: block },
        at: now,
        signed: { root: tree.root as Hex, ts, signature, proof: proofs.get(taskKey(taskId))! as Hex[] },
      };
    });
    const accepted = open.length;
    await db.setAnswers(id, account, existing);
    await db.setClock(id, account, { t: now, block });
    await db.addExpert(id, account);
    return { ok: true, accepted, clamped: scale < 1 };
  });
}
