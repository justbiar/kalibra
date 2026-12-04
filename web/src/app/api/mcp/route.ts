import type { NextRequest } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildMcpServer } from "@/server/mcp";
import { kv } from "@/server/store";

export const maxDuration = 60;

const PER_IP_PER_DAY = 500;

/** Kalibra as a remote MCP server (Streamable HTTP, stateless, JSON responses). No auth: tools are read-only or create review drafts. */
async function serve(req: NextRequest) {
  if (req.method === "POST") {
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const key = `mcp:${new Date().toISOString().slice(0, 10)}:${ip}`;
    const used = (await kv.get<number>(key)) ?? 0;
    if (used >= PER_IP_PER_DAY) {
      return Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Daily request limit reached" }, id: null }, { status: 429 });
    }
    await kv.set(key, used + 1);
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = buildMcpServer(req.nextUrl.origin);
  await server.connect(transport);
  return transport.handleRequest(req);
}

export const POST = serve;
export const GET = serve;
export const DELETE = serve;
