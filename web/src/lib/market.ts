"use client";

import { useQuery } from "@tanstack/react-query";
import type { PayMode } from "./quiz";
import { formatUnits } from "viem";
import { useConnection, useReadContract, useReadContracts } from "wagmi";
import { kalibraPoolAbi } from "./abi";
import { getJson } from "./api";
import { POOL_ADDRESS, USDC_DECIMALS } from "./wagmi";
import type { Choice } from "./signing";
import type { Access } from "./access";

export type Listing = {
  title: string;
  description: string;
  category: string;
  requirements: string;
  companyName: string;
  access?: Access;
};

export type PoolSummary = {
  id: string;
  company: string;
  companyDomain: string | null;
  listing: Listing | null;
  payMode: PayMode;
  hasQuiz: boolean;
  ratePerTask: string;
  taskCount: number;
  experts: number;
  budget: string;
  claimed: string;
  totalStaked: string;
  minStake: string;
  endTime: number;
  challengeWindow: number;
  /** endTime + challengeWindow, pushed back by company vetoes. Stakes unlock and the leftover refunds after it. */
  closesAt: number;
  vetoes: number;
  closed: boolean;
  hasPendingRoot: boolean;
};

export type Profile = { name: string; headline: string; expertise: string[]; github: string; updatedAt: number };

export type Task = { id: string; prompt: string; a: string; b: string };
export type SavedAnswer = { choice: Choice; activeMs: number; at: number; epoch?: number; paid?: boolean; reason?: string };
export type TasksRes = { listing: Listing | null; tasks: Task[]; ratePerTask: string; payMode: PayMode; answers: Record<string, SavedAnswer>; staked: boolean };
export type PayoutRes = {
  finalRoot: string;
  finalTotal: string;
  pending: { root: string; total: string; finalizesAt: number } | null;
  epochs: { n: number; root: string; total: string; values: [string, string, string][]; postTx: string; vetoed: boolean }[];
  mine: { cumulative: string; proof: `0x${string}`[] } | null;
};

/** USDC amount (6 decimals) as a short human string. */
export const usd = (v: bigint | string | number) => {
  const n = Number(formatUnits(BigInt(v), USDC_DECIMALS));
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
};

/** Stake an expert puts down to join: the pool's minimum, or 1 USDC when the pool sets none. */
export const stakeAmount = (minStake: string | bigint) => (BigInt(minStake) > 0n ? BigInt(minStake) : 1_000_000n);

export const poolTitle = (p: Pick<PoolSummary, "id" | "listing">) => p.listing?.title ?? `Pool #${p.id}`;

export function usePoolList() {
  return useQuery({
    queryKey: ["pools"],
    queryFn: () => getJson<{ pools: PoolSummary[] }>("/api/pools").then((r) => r.pools),
    refetchInterval: 30_000,
  });
}

export type GithubLink = {
  login: string;
  id: number;
  name: string | null;
  avatarUrl: string;
  profileUrl: string;
  accountCreatedAt: string;
  publicRepos: number;
  followers: number;
  verifiedAt: number;
  simulated?: boolean;
};
export type OrcidLink = {
  orcid: string;
  name: string | null;
  profileUrl: string;
  works: number | null;
  verifiedAt: number;
  simulated?: boolean;
};
type ProfileRes = {
  profile: Profile | null;
  github: GithubLink | null;
  githubAvailable: boolean;
  orcid: OrcidLink | null;
  orcidAvailable: boolean;
};

const profileQuery = (address?: string) => ({
  queryKey: ["profile", address?.toLowerCase()],
  queryFn: () => getJson<ProfileRes>(`/api/experts/${address}/profile`),
  enabled: Boolean(address),
});

export function useProfile(address?: string) {
  return useQuery({ ...profileQuery(address), select: (r: ProfileRes) => r.profile });
}

/** A GitHub account this browser verified that the next profile save will attach. */
export function usePendingGithub() {
  return useQuery({
    queryKey: ["github-pending"],
    queryFn: () => getJson<{ pending: GithubLink | null }>("/api/github/pending").then((r) => r.pending),
  });
}

/** The expert's verified GitHub account (same request as the profile). */
export function useGithubLink(address?: string) {
  return useQuery({ ...profileQuery(address), select: (r: ProfileRes) => ({ link: r.github, available: r.githubAvailable }) });
}

/** An ORCID iD this browser verified that the next profile save will attach. */
export function usePendingOrcid() {
  return useQuery({
    queryKey: ["orcid-pending"],
    queryFn: () => getJson<{ pending: OrcidLink | null }>("/api/orcid/pending").then((r) => r.pending),
  });
}

/** The expert's verified ORCID iD (same request as the profile). */
export function useOrcidLink(address?: string) {
  return useQuery({ ...profileQuery(address), select: (r: ProfileRes) => ({ link: r.orcid, available: r.orcidAvailable }) });
}

export function useStake(poolId: string) {
  const { address } = useConnection();
  return useReadContract({
    address: POOL_ADDRESS as `0x${string}`,
    abi: kalibraPoolAbi,
    functionName: "stakeOf",
    args: [BigInt(poolId), address!],
    query: { enabled: Boolean(address && POOL_ADDRESS) },
  });
}

/** stakeOf and claimedOf for the connected wallet in every listed pool. */
export function useMyPositions(ids: string[]) {
  const { address } = useConnection();
  const reads = useReadContracts({
    contracts: ids.flatMap((id) => [
      { address: POOL_ADDRESS as `0x${string}`, abi: kalibraPoolAbi, functionName: "stakeOf" as const, args: [BigInt(id), address!] as const },
      { address: POOL_ADDRESS as `0x${string}`, abi: kalibraPoolAbi, functionName: "claimedOf" as const, args: [BigInt(id), address!] as const },
    ]),
    query: { enabled: Boolean(address && POOL_ADDRESS) && ids.length > 0 },
  });
  const byId: Record<string, { stake: bigint; claimed: bigint }> = {};
  ids.forEach((id, i) => {
    byId[id] = {
      stake: (reads.data?.[i * 2]?.result as bigint | undefined) ?? 0n,
      claimed: (reads.data?.[i * 2 + 1]?.result as bigint | undefined) ?? 0n,
    };
  });
  return { byId, isLoading: reads.isLoading, refetch: reads.refetch };
}

export function poolStatus(p: Pick<PoolSummary, "closed" | "endTime" | "closesAt">, now: bigint) {
  if (p.closed) return { label: "Closed", tone: "muted" as const };
  if (now === 0n) return { label: "", tone: "muted" as const };
  if (now < BigInt(p.endTime)) return { label: "Open", tone: "open" as const };
  if (now < BigInt(p.closesAt)) return { label: "Final review", tone: "warn" as const };
  return { label: "Ended", tone: "muted" as const };
}

export function timeLeft(endTime: number, now: bigint) {
  const s = endTime - Number(now);
  if (now === 0n) return "";
  if (s <= 0) return "ended";
  if (s < 3600) return `${Math.ceil(s / 60)}m left`;
  if (s < 86400) return `${Math.floor(s / 3600)}h left`;
  return `${Math.floor(s / 86400)}d left`;
}
