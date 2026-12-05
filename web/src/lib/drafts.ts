import type { Choice } from "./signing";
import type { DraftTask } from "./sampleTasks";
import type { PayMode, QuizDraft } from "./quiz";
import type { Listing } from "./market";

/** Everything needed to (re)upload a pool's tasks. Kept in localStorage until the upload succeeds. */
export type PoolDraft = {
  listing: Listing;
  tasks: DraftTask[];
  honeypots: Record<string, Choice>;
  salt: string;
  ratePerTask: string;
  payMode?: PayMode;
  quiz?: QuizDraft | null;
};

export const draftKey = (poolId: string) => `kalibra:draft:${poolId}`;

export function loadDraft(poolId: string): PoolDraft | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(draftKey(poolId));
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as PoolDraft;
    return d.listing ? d : null;
  } catch {
    return null;
  }
}
