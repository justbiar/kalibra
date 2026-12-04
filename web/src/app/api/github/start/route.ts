import type { NextRequest } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { handle, HttpError, requireSignature } from "@/server/chain";
import { startGithubLink } from "@/server/github";

/** Signed by the expert's wallet; returns GitHub's consent URL with a one-time state for that wallet. */
export function POST(req: NextRequest) {
  return handle(async () => {
    const { account, ts, signature, payload } = (await req.json()) as {
      account: Address;
      ts: number;
      signature: Hex;
      payload: { next?: string };
    };
    if (!isAddress(account)) throw new HttpError(400, "Bad address");
    await requireSignature({ action: "link-github", poolId: "0", payload, ts, account, signature });
    return { url: await startGithubLink(account, signature, payload?.next, req.nextUrl.origin) };
  });
}
