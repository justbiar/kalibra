import type { NextRequest } from "next/server";
import { handle } from "@/server/chain";
import { getPendingGithub, TICKET_COOKIE } from "@/server/github";

/** The GitHub account this browser verified but has not attached to a wallet yet. */
export function GET(req: NextRequest) {
  return handle(async () => ({ pending: await getPendingGithub(req.cookies.get(TICKET_COOKIE)?.value) }));
}
