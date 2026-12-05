"use client";

import { CHAIN_NAME } from "@/lib/chain";
import { formatUnits } from "viem";
import { usePools } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { USDC_DECIMALS } from "@/lib/wagmi";

const fmt = (v: bigint) => {
  const n = Number(formatUnits(v, USDC_DECIMALS));
  return n >= 1000 ? `${(n / 1000).toFixed(1)}K` : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
};

/** Live numbers read straight from the KalibraPool contract on Fuji. */
export function LiveStats() {
  const { pools, isLoading } = usePools();
  const t = useT();
  const data = pools.map((p) => p.data).filter((p): p is NonNullable<typeof p> => Boolean(p));
  const sum = (k: "budget" | "claimed" | "totalStaked") => data.reduce((s, p) => s + p[k], 0n);

  const stats = [
    [t.statPools, isLoading ? "…" : String(data.length)],
    [t.statEscrow, isLoading ? "…" : fmt(sum("budget") - sum("claimed"))],
    [t.statPaid, isLoading ? "…" : fmt(sum("claimed"))],
    [t.statStake, isLoading ? "…" : fmt(sum("totalStaked"))],
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {stats.map(([label, value]) => (
        <div key={label} className="flex min-h-44 flex-col justify-between rounded-[var(--radius-card)] bg-flame p-5 text-white">
          <span className="text-sm text-white/85">{label}</span>
          <span className="display text-6xl sm:text-7xl">{value}</span>
        </div>
      ))}
      <p className="col-span-full text-right text-xs text-ink/45">{t.statLive} {CHAIN_NAME}</p>
    </div>
  );
}
