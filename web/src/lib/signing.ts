import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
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
  | "demo-verify"
  | "verify-domain"
  | "set-quiz"
  | "take-quiz"
  | "export-answers";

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

/**
 * The chain id and the KalibraPool address are part of every message, so a signature made for one deployment
 * (the main site, the demo, the L1) proves nothing on another. KalibraPool.answersDigest builds the same string.
 */
export function actionMessage(action: SignedAction, poolId: string, payload: unknown, ts: number): string {
  return [
    "Kalibra",
    // Same default as lib/chain.ts (Fuji); read here directly so the Node scripts can import this file too.
    `chain: ${Number(process.env.NEXT_PUBLIC_CHAIN_ID || 43113)}`,
    `contract: ${(process.env.NEXT_PUBLIC_POOL_ADDRESS || "").toLowerCase()}`,
    `action: ${action}`,
    `pool: ${poolId}`,
    `payload: ${keccak256(toHex(stableJson(payload)))}`,
    `time: ${ts}`,
  ].join("\n");
}

// Honeypot and answer trees. KalibraPool.recordChecks checks both against these exact leaf formats.
export const GOLD_LEAF = ["bytes32", "uint8", "bytes32"] as const; // (taskKey, choice, salt)
export const ANSWER_LEAF = ["bytes32", "uint8"] as const; // (taskKey, choice)

export const taskKey = (taskId: string) => keccak256(toHex(taskId));
export const choiceNum = (c: Choice) => (c === "A" ? 1 : 2);
/** Each honeypot leaf has its own salt, so revealing one honeypot to slash says nothing about the others. */
export const goldSalt = (salt: string, taskId: string) => keccak256(toHex(`${salt}:${taskId}`));

export function honeypotTree(honeypots: Record<string, Choice>, salt: string) {
  const leaves = Object.entries(honeypots)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, c]) => [taskKey(id), choiceNum(c), goldSalt(salt, id)] as [string, number, string]);
  return leaves.length ? StandardMerkleTree.of(leaves, [...GOLD_LEAF]) : null;
}

/**
 * Commitment to the honeypot set, stored on chain as `honeypotHash` when the pool is created:
 * the Merkle root of the salted honeypot answers. A pool without honeypots commits to a hash of its salt,
 * which no slash proof can match.
 */
export function honeypotCommitment(honeypots: Record<string, Choice>, salt: string): `0x${string}` {
  return (honeypotTree(honeypots, salt)?.root as `0x${string}` | undefined) ?? keccak256(toHex(`no-honeypots:${salt}`));
}

/** The tree of a batch of answers. The expert signs only its root (payload {answersRoot}). */
export function answersTree(answers: Record<string, { choice: Choice }>) {
  const leaves = Object.entries(answers)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, a]) => [taskKey(id), choiceNum(a.choice)] as [string, number]);
  return StandardMerkleTree.of(leaves, [...ANSWER_LEAF]);
}
