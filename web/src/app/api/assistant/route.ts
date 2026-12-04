import type { NextRequest } from "next/server";
import { handle, HttpError } from "@/server/chain";
import { kv } from "@/server/store";
import { runAssistant } from "@/server/assistant";
import { assistantProvider } from "@/server/ai";

export const maxDuration = 120;

const PER_IP_PER_DAY = 60;
const GLOBAL_PER_DAY = 2000;
const MAX_MESSAGES = 30;
const MAX_CHARS = 4000;

/** Site assistant that interviews a company and drafts a project. No wallet needed; limited per IP. */
export function POST(req: NextRequest) {
  return handle(async () => {
    if (!assistantProvider.configured()) throw new HttpError(503, "The AI assistant is not configured on this server");
    const body = (await req.json()) as { messages?: { role: string; content: string }[] };
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0 || messages.length > MAX_MESSAGES) throw new HttpError(400, "Start a new conversation to continue");
    for (const m of messages) {
      if ((m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string" || !m.content.trim() || m.content.length > MAX_CHARS) {
        throw new HttpError(400, "Bad message");
      }
    }
    if (messages[messages.length - 1].role !== "user") throw new HttpError(400, "The last message must be yours");

    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const day = new Date().toISOString().slice(0, 10);
    const ipKey = `assistant:${day}:${ip}`;
    const allKey = `assistant:${day}:all`;
    const [used, usedAll] = await Promise.all([kv.get<number>(ipKey), kv.get<number>(allKey)]);
    if ((used ?? 0) >= PER_IP_PER_DAY) throw new HttpError(429, "Daily assistant limit reached. Use the manual form, or come back tomorrow.");
    if ((usedAll ?? 0) >= GLOBAL_PER_DAY) throw new HttpError(429, "The assistant's daily budget for this demo is used up. Use the manual form.");
    await Promise.all([kv.set(ipKey, (used ?? 0) + 1), kv.set(allKey, (usedAll ?? 0) + 1)]);

    return runAssistant(messages.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })));
  });
}
