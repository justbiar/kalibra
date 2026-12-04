import type { NextRequest } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { handle, HttpError, requireSignature } from "@/server/chain";
import { linkSimulatedGithub } from "@/server/github";
import { linkSimulatedOrcid } from "@/server/orcid";

/**
 * Demo site only (NEXT_PUBLIC_DEMO_MODE=1): links a simulated GitHub account or ORCID iD to the
 * signing demo wallet, so visitors can try projects that require one without signing in anywhere.
 * The link is marked `simulated` and the UI labels it. The main site answers 404.
 */
export function POST(req: NextRequest) {
  return handle(async () => {
    if (process.env.NEXT_PUBLIC_DEMO_MODE !== "1") throw new HttpError(404, "Not found");
    const { account, ts, signature, payload } = (await req.json()) as {
      account: Address;
      ts: number;
      signature: Hex;
      payload: { kind: "github" | "orcid" };
    };
    if (!isAddress(account)) throw new HttpError(400, "Bad address");
    await requireSignature({ action: "demo-verify", poolId: "0", payload, ts, account, signature });
    if (payload.kind === "github") return { github: await linkSimulatedGithub(account) };
    if (payload.kind === "orcid") return { orcid: await linkSimulatedOrcid(account) };
    throw new HttpError(400, "kind must be github or orcid");
  });
}
