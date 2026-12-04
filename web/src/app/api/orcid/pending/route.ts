import type { NextRequest } from "next/server";
import { handle } from "@/server/chain";
import { getPendingOrcid, ORCID_TICKET_COOKIE as TICKET_COOKIE } from "@/server/orcid";

/** The ORCID iD this browser verified but has not attached to a wallet yet. */
export function GET(req: NextRequest) {
  return handle(async () => ({ pending: await getPendingOrcid(req.cookies.get(TICKET_COOKIE)?.value) }));
}
