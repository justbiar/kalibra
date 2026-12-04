import "server-only";
import { HttpError } from "./chain";
import { kv } from "./store";
import type { ProjectDraft } from "./assistant";

const TTL_MS = 7 * 24 * 3600 * 1000;

/** Project drafts made outside the form (for example by an AI agent over MCP), opened later in the browser to fund. */
export async function saveDraft(draft: ProjectDraft, source: string) {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  await kv.set(`draft:${id}`, { draft, source, createdAt: Date.now() });
  return id;
}

export async function loadDraft(id: string) {
  if (!/^[0-9a-f]{24}$/.test(id)) throw new HttpError(400, "Bad draft id");
  const row = await kv.get<{ draft: ProjectDraft; source: string; createdAt: number }>(`draft:${id}`);
  if (!row || Date.now() - row.createdAt > TTL_MS) throw new HttpError(404, "Draft not found or expired");
  return row;
}
