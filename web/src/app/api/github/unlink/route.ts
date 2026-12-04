import type { NextRequest } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { handle, HttpError, requireSignature } from "@/server/chain";
import { unlinkGithub } from "@/server/github";

export function POST(req: NextRequest) {
  return handle(async () => {
    const { account, ts, signature, payload } = (await req.json()) as { account: Address; ts: number; signature: Hex; payload: object };
    if (!isAddress(account)) throw new HttpError(400, "Bad address");
    await requireSignature({ action: "unlink-github", poolId: "0", payload, ts, account, signature });
    await unlinkGithub(account);
    return { ok: true };
  });
}
