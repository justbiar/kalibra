import type { NextRequest } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { cleanQuiz, isPayMode, type PayMode } from "@/lib/quiz";
import { handle, HttpError, parsePoolId, publicClient, readPool, readStake, requireSignature } from "@/server/chain";
import { db, type Listing, type PoolMeta } from "@/server/store";
import { honeypotCommitment, type Choice } from "@/lib/signing";
import { isAccess } from "@/lib/access";

const MAX_TASKS = 200;
const MAX_FIELD = 8_000;

/** Tasks for an expert. Honeypot flags and answers are never returned. */
export function GET(req: NextRequest, ctx: RouteContext<"/api/pools/[id]/tasks">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const poolId = parsePoolId(id);
    const address = req.nextUrl.searchParams.get("address");
    const meta = await db.getMeta(id);
    if (!meta) return { listing: null, tasks: [], ratePerTask: "0", answers: {}, staked: false };

    let staked = false;
    let answers = {};
    if (address && isAddress(address)) {
      staked = (await readStake(poolId, address)) > 0n;
      answers = await db.getAnswers(id, address);
      // The server clock starts when a staked expert first opens the tasks; answers can only claim time after it.
      if (staked && !(await db.getClock(id, address))) {
        await db.setClock(id, address, { t: Date.now(), block: (await publicClient.getBlockNumber()).toString() });
      }
    }
    return {
      listing: meta.listing ?? null,
      tasks: meta.tasks,
      ratePerTask: meta.ratePerTask,
      payMode: meta.payMode ?? "task",
      answers,
      staked,
    };
  });
}

type UploadPayload = {
  listing: Listing;
  ratePerTask: string;
  tasks: PoolMeta["tasks"];
  honeypots: Record<string, Choice>;
  salt: string;
  payMode?: PayMode;
  quiz?: unknown;
};

/** Company uploads its (already redacted) tasks. Must match the honeypot commitment stored on chain. */
export function POST(req: NextRequest, ctx: RouteContext<"/api/pools/[id]/tasks">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const poolId = parsePoolId(id);
    const body = (await req.json()) as { account: Address; ts: number; signature: Hex; payload: UploadPayload };
    const { account, ts, signature, payload } = body;

    await requireSignature({ action: "upload-tasks", poolId: id, payload, ts, account, signature });
    const pool = await readPool(poolId);
    if (pool.company.toLowerCase() !== account.toLowerCase()) throw new HttpError(403, "Only the pool's company can upload tasks");
    if (await db.getMeta(id)) throw new HttpError(409, "Tasks already uploaded for this pool");

    const { tasks, honeypots, salt } = payload;
    if (!Array.isArray(tasks) || tasks.length === 0 || tasks.length > MAX_TASKS) throw new HttpError(400, "1 to 200 tasks");
    const ids = new Set<string>();
    for (const t of tasks) {
      if (typeof t.id !== "string" || ids.has(t.id)) throw new HttpError(400, "Task ids must be unique strings");
      for (const f of [t.prompt, t.a, t.b]) {
        if (typeof f !== "string" || f.length === 0 || f.length > MAX_FIELD) throw new HttpError(400, `Task ${t.id}: empty or too long field`);
      }
      ids.add(t.id);
    }
    for (const [taskId, ans] of Object.entries(honeypots ?? {})) {
      if (!ids.has(taskId) || (ans !== "A" && ans !== "B")) throw new HttpError(400, `Bad honeypot ${taskId}`);
    }
    if (honeypotCommitment(honeypots, salt) !== pool.honeypotHash) {
      throw new HttpError(400, "Honeypots do not match the commitment stored on chain at pool creation");
    }
    const l = payload.listing;
    const str = (v: unknown, max: number, name: string, required = true) => {
      if (typeof v !== "string" || v.length > max || (required && v.trim().length === 0)) throw new HttpError(400, `Bad listing ${name}`);
      return v.trim();
    };
    const bad = (name: string): never => {
      throw new HttpError(400, `Bad listing ${name}`);
    };
    const listing: Listing = {
      title: str(l?.title, 120, "title"),
      description: str(l?.description, 4000, "description"),
      category: str(l?.category, 60, "category"),
      requirements: str(l?.requirements, 2000, "requirements", false),
      companyName: str(l?.companyName, 80, "company name"),
      access: l?.access === undefined ? "open" : isAccess(l.access) ? l.access : bad("access"),
    };
    if (!/^\d+$/.test(payload.ratePerTask) || BigInt(payload.ratePerTask) === 0n) throw new HttpError(400, "Bad ratePerTask");
    if (payload.payMode !== undefined && !isPayMode(payload.payMode)) throw new HttpError(400, "Bad payMode");
    const quiz = payload.quiz === undefined || payload.quiz === null ? undefined : cleanQuiz(payload.quiz);
    if (typeof quiz === "string") throw new HttpError(400, quiz);

    await db.setMeta({
      poolId: id,
      company: account.toLowerCase(),
      listing,
      ratePerTask: payload.ratePerTask,
      payMode: payload.payMode ?? "task",
      ...(quiz ? { quiz } : {}),
      tasks: tasks.map(({ id, prompt, a, b }) => ({ id, prompt, a, b })),
      honeypots,
      salt,
      createdAt: Date.now(),
    });
    return { ok: true, tasks: tasks.length, honeypots: Object.keys(honeypots).length };
  });
}
