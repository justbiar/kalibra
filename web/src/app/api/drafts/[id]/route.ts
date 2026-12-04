import type { NextRequest } from "next/server";
import { handle } from "@/server/chain";
import { loadDraft } from "@/server/drafts";

export function GET(_req: NextRequest, ctx: RouteContext<"/api/drafts/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const { draft, source } = await loadDraft(id);
    return { draft, source };
  });
}
