import type { NextRequest } from "next/server";
import type { Address, Hex } from "viem";
import { handle, HttpError, requireSignature } from "@/server/chain";
import { kv } from "@/server/store";
import { generateTasks, MAX_CHECKS, MAX_TASKS, MODEL, type GenerateInput } from "@/server/generate";

export const maxDuration = 120;

const PER_WALLET_PER_DAY = 5;
const GLOBAL_PER_DAY = 100;

/** A company describes what it wants evaluated; Claude drafts the tasks. The company reviews them before funding. */
export function POST(req: NextRequest) {
  return handle(async () => {
    const { account, ts, signature, payload } = (await req.json()) as {
      account: Address;
      ts: number;
      signature: Hex;
      payload: GenerateInput;
    };
    if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, "AI task generation is not configured on this server");
    // Signed so the shared API key is spent only by wallets, and per-wallet limits apply.
    await requireSignature({ action: "generate-tasks", poolId: "0", payload, ts, account, signature });

    const brief = typeof payload.brief === "string" ? payload.brief.trim() : "";
    if (brief.length < 20 || brief.length > 3000) throw new HttpError(400, "Describe the project in 20 to 3000 characters");
    const count = Math.floor(Number(payload.count));
    const checks = Math.floor(Number(payload.checks));
    if (!(count >= 1 && count <= MAX_TASKS)) throw new HttpError(400, `1 to ${MAX_TASKS} tasks per generation`);
    if (!(checks >= 1 && checks <= MAX_CHECKS)) throw new HttpError(400, `1 to ${MAX_CHECKS} check tasks per generation`);
    const short = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : fallback);

    const day = new Date().toISOString().slice(0, 10);
    const walletKey = `ai:${day}:${account.toLowerCase()}`;
    const globalKey = `ai:${day}:all`;
    const [used, usedAll] = await Promise.all([kv.get<number>(walletKey), kv.get<number>(globalKey)]);
    if ((used ?? 0) >= PER_WALLET_PER_DAY) throw new HttpError(429, `Daily limit reached (${PER_WALLET_PER_DAY} generations per wallet)`);
    if ((usedAll ?? 0) >= GLOBAL_PER_DAY) throw new HttpError(429, "Daily AI generation budget for this demo is used up. Try tomorrow.");
    await Promise.all([kv.set(walletKey, (used ?? 0) + 1), kv.set(globalKey, (usedAll ?? 0) + 1)]);

    let tasks;
    try {
      tasks = await generateTasks({
        brief,
        category: short(payload.category, "General"),
        language: short(payload.language, "English"),
        count,
        checks,
      });
    } catch (e) {
      // A failed generation does not count against the wallet's daily limit.
      await kv.set(walletKey, used ?? 0);
      throw e;
    }
    return { model: MODEL, tasks, remainingToday: PER_WALLET_PER_DAY - (used ?? 0) - 1 };
  });
}
