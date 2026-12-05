import "server-only";
import { kalibraPoolAbi } from "@/lib/abi";
import { POOL, publicClient, readPool } from "./chain";
import { db } from "./store";

export type PoolSummary = Awaited<ReturnType<typeof summarize>>;

async function summarize(id: string) {
  const [p, meta, experts] = await Promise.all([readPool(BigInt(id)), db.getMeta(id), db.getExperts(id)]);
  const domain = await db.getCompanyDomain(p.company);
  return {
    id,
    company: p.company,
    /** Domain the company wallet proved it controls (DNS TXT or .well-known file), or null. */
    companyDomain: domain?.domain ?? null,
    listing: meta?.listing ?? null,
    payMode: meta?.payMode ?? "task",
    hasQuiz: !!meta?.quiz,
    ratePerTask: meta?.ratePerTask ?? "0",
    taskCount: meta?.tasks.length ?? 0,
    experts: experts.length,
    budget: p.budget.toString(),
    claimed: p.claimed.toString(),
    totalStaked: p.totalStaked.toString(),
    minStake: p.minStake.toString(),
    endTime: Number(p.endTime),
    challengeWindow: Number(p.challengeWindow),
    closesAt: Number(p.closesAt),
    vetoes: p.vetoes,
    closed: p.closed,
    hasPendingRoot: p.pendingPostedAt > 0n,
  };
}

/** Every pool on chain joined with its off-chain listing, newest first. Honeypots are never included. */
export async function listPools() {
  const count = Number(await publicClient.readContract({ address: POOL, abi: kalibraPoolAbi, functionName: "poolCount" }));
  const ids = Array.from({ length: count }, (_, i) => String(count - i));
  return Promise.all(ids.map(summarize));
}

export const getPoolSummary = summarize;
