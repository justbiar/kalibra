import type { NextRequest } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { handle, HttpError, parsePoolId, readPool, requireSignature } from "@/server/chain";
import { db } from "@/server/store";
import { cleanQuiz, QUIZ_RETRY_MS } from "@/lib/quiz";

/** The pool's qualification test without its answers, and this expert's last result. */
export function GET(req: NextRequest, ctx: RouteContext<"/api/pools/[id]/quiz">) {
  return handle(async () => {
    const { id } = await ctx.params;
    parsePoolId(id);
    const meta = await db.getMeta(id);
    if (!meta?.quiz) return { quiz: null, result: null };
    const address = req.nextUrl.searchParams.get("address");
    const result = address && isAddress(address) ? ((await db.getQuizResult(id, address)) ?? null) : null;
    return {
      quiz: { questions: meta.quiz.questions, passPct: meta.quiz.passPct },
      result,
      retryAt: result && !result.passed ? result.lastAt + QUIZ_RETRY_MS : null,
    };
  });
}

type Body = { account: Address; ts: number; signature: Hex; payload: { mode: "take"; answers: Record<string, number> } | { mode: "set"; quiz: unknown } };

/**
 * mode "take": an expert submits the test (signed). It is graded here; nothing is paid or staked.
 * mode "set": the company adds a test to a pool that has none yet (signed by the pool's company wallet).
 */
export function POST(req: NextRequest, ctx: RouteContext<"/api/pools/[id]/quiz">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const poolId = parsePoolId(id);
    const { account, ts, signature, payload } = (await req.json()) as Body;
    const meta = await db.getMeta(id);
    if (!meta) throw new HttpError(404, "No tasks uploaded for this pool");

    if (payload?.mode === "set") {
      await requireSignature({ action: "set-quiz", poolId: id, payload, ts, account, signature });
      const pool = await readPool(poolId);
      if (pool.company.toLowerCase() !== account.toLowerCase()) throw new HttpError(403, "Only the pool's company can add a test");
      if (meta.quiz) throw new HttpError(409, "This pool already has a qualification test");
      const quiz = cleanQuiz(payload.quiz);
      if (typeof quiz === "string") throw new HttpError(400, quiz);
      await db.setMeta({ ...meta, quiz });
      return { ok: true, questions: quiz.questions.length };
    }

    await requireSignature({ action: "take-quiz", poolId: id, payload, ts, account, signature });
    if (!meta.quiz) throw new HttpError(404, "This pool has no qualification test");
    const prev = await db.getQuizResult(id, account);
    if (prev?.passed) return { result: prev };
    if (prev && Date.now() < prev.lastAt + QUIZ_RETRY_MS) throw new HttpError(429, "You can retake the test 24 hours after your last try");
    const given = payload?.mode === "take" ? (payload.answers ?? {}) : {};
    const total = meta.quiz.questions.length;
    const score = meta.quiz.questions.filter((q) => Number(given[q.id]) === meta.quiz!.answers[q.id]).length;
    const result = { passed: score * 100 >= total * meta.quiz.passPct, score, total, attempts: (prev?.attempts ?? 0) + 1, lastAt: Date.now() };
    await db.setQuizResult(id, account, result);
    return { result };
  });
}
