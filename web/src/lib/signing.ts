import { keccak256, toHex } from "viem";

// Messages a wallet signs to authorize an API call. Shared by client and server so both
// build exactly the same string. The payload hash binds the signature to the request body.

export type Choice = "A" | "B";

export type SignedAction =
  | "upload-tasks"
  | "submit-answers"
  | "settle"
  | "save-profile"
  | "generate-tasks"
  | "unlink-github"
  | "unlink-orcid"
  | "demo-verify";

export const SIGNATURE_TTL_MS = 10 * 60 * 1000;

export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson((v as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

export function actionMessage(action: SignedAction, poolId: string, payload: unknown, ts: number): string {
  return [
    "Kalibra",
    `action: ${action}`,
    `pool: ${poolId}`,
    `payload: ${keccak256(toHex(stableJson(payload)))}`,
    `time: ${ts}`,
  ].join("\n");
}

/** Commitment to the honeypot set, stored on chain as `honeypotHash` when the pool is created. */
export function honeypotCommitment(honeypots: Record<string, Choice>, salt: string): `0x${string}` {
  return keccak256(toHex(stableJson({ honeypots, salt })));
}
