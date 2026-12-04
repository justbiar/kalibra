import type { NextRequest } from "next/server";
import { RPC_URL } from "@/lib/chain";

/**
 * JSON-RPC pass-through to this deployment's chain, for the browser.
 * The managed Kalibra L1 node rate-limits bursts and its error responses carry no CORS headers, so the browser
 * talks to this same-origin route instead and the server retries briefly on 429 and 5xx.
 */
export async function POST(req: NextRequest) {
  const body = await req.text();
  if (body.length > 200_000) return Response.json({ error: "Request too large" }, { status: 413 });
  let last: Response | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    last = await fetch(RPC_URL, { method: "POST", headers: { "content-type": "application/json" }, body });
    if (last.status !== 429 && last.status < 500) break;
    await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
  }
  return new Response(last!.body, { status: last!.status, headers: { "content-type": "application/json" } });
}
