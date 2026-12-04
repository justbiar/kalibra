import type { NextRequest } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { handle, HttpError, requireSignature } from "@/server/chain";
import { unlinkOrcid } from "@/server/orcid";

export function POST(req: NextRequest) {
  return handle(async () => {
    const { account, ts, signature, payload } = (await req.json()) as { account: Address; ts: number; signature: Hex; payload: object };
    if (!isAddress(account)) throw new HttpError(400, "Bad address");
    await requireSignature({ action: "unlink-orcid", poolId: "0", payload, ts, account, signature });
    await unlinkOrcid(account);
    return { ok: true };
  });
}
