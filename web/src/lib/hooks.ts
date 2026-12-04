"use client";

import { useConnection, useReadContract, useReadContracts } from "wagmi";
import { kalibraPoolAbi, erc20Abi } from "./abi";
import { POOL_ADDRESS, USDC_ADDRESS } from "./wagmi";

export function usePools() {
  const enabled = Boolean(POOL_ADDRESS);
  const count = useReadContract({
    address: POOL_ADDRESS || undefined,
    abi: kalibraPoolAbi,
    functionName: "poolCount",
    query: { enabled },
  });
  const n = Number(count.data ?? 0n);
  const pools = useReadContracts({
    contracts: Array.from({ length: n }, (_, i) => ({
      address: POOL_ADDRESS as `0x${string}`,
      abi: kalibraPoolAbi,
      functionName: "getPool" as const,
      args: [BigInt(i + 1)] as const,
    })),
    query: { enabled: enabled && n > 0 },
  });
  return {
    pools: (pools.data ?? []).map((r, i) => ({ id: BigInt(i + 1), data: r.result })),
    refetch: () => {
      count.refetch();
      pools.refetch();
    },
    isLoading: count.isLoading || pools.isLoading,
  };
}

export function useUsdc() {
  const { address } = useConnection();
  const reads = useReadContracts({
    contracts: [
      { address: USDC_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [address!] },
      {
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: "allowance",
        args: [address!, (POOL_ADDRESS || address)!],
      },
    ],
    query: { enabled: Boolean(address) },
  });
  return {
    balance: reads.data?.[0]?.result as bigint | undefined,
    allowance: reads.data?.[1]?.result as bigint | undefined,
    refetch: reads.refetch,
  };
}
