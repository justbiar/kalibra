"use client";

import Link from "next/link";
import { useTx } from "@/lib/i18n";
import { useQueries } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { kalibraPoolAbi } from "@/lib/abi";
import { EXPLORER, POOL_ADDRESS } from "@/lib/wagmi";
import { getJson } from "@/lib/api";
import { useNow } from "@/lib/useNow";
import { poolTitle, usd, useMyPositions, usePoolList, type PayoutRes } from "@/lib/market";
import { Empty, PageHeader, StatCard } from "@/components/ui";
import { ConnectButton } from "@/components/ConnectButton";
import { TxButton } from "@/components/TxButton";

export default function EarningsPage() {
  const { address } = useConnection();
  const pools = usePoolList();
  const ids = (pools.data ?? []).map((p) => p.id);
  const pos = useMyPositions(ids);
  const now = useNow();
  const tx = useTx();
  const joined = (pools.data ?? []).filter((p) => pos.byId[p.id]?.stake > 0n || pos.byId[p.id]?.claimed > 0n);

  const payouts = useQueries({
    queries: joined.map((p) => ({
      queryKey: ["payouts", p.id, address],
      queryFn: () => getJson<PayoutRes>(`/api/pools/${p.id}/payouts?address=${address}`),
      enabled: Boolean(address),
      refetchInterval: 20_000,
    })),
  });

  if (!address) {
    return (
      <>
        <PageHeader title={tx("Earnings", "Kazançlar")} />
        <Empty title={tx("Connect your wallet", "Cüzdanını bağla")} action={<ConnectButton />}>
          {tx("Your earnings live on chain. Connect the wallet you work with to see and claim them.", "Kazancın zincirde durur. Görmek ve çekmek için çalıştığın cüzdanı bağla.")}
        </Empty>
      </>
    );
  }

  const rows = joined.map((p, i) => {
    const d = payouts[i]?.data;
    const final = BigInt(d?.mine?.cumulative ?? "0");
    const claimed = pos.byId[p.id].claimed;
    const pendingVals = d?.pending ? d.epochs.find((e) => e.root === d.pending!.root)?.values : undefined;
    const pendingMine = BigInt(pendingVals?.find((v) => v[1].toLowerCase() === address.toLowerCase())?.[2] ?? "0");
    return {
      p,
      d,
      final,
      claimed,
      claimable: final > claimed ? final - claimed : 0n,
      inReview: pendingMine > final ? pendingMine - final : 0n,
      stake: pos.byId[p.id].stake,
    };
  });
  const sum = (k: "claimable" | "inReview" | "claimed" | "stake") => rows.reduce((s, r) => s + r[k], 0n);
  const refetch = () => {
    pos.refetch();
    payouts.forEach((q) => q.refetch());
  };

  return (
    <>
      <PageHeader
        title={tx("Earnings", "Kazançlar")}
        sub={tx(
          "Every payout is a Merkle root on Avalanche. You claim straight from the escrow contract; nobody can hold your funds.",
          "Her ödeme Avalanche'ta bir Merkle root. Doğrudan escrow kontratından çekersin; kimse paranı tutamaz.",
        )}
      />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={tx("Claimable now", "Şimdi çekilebilir")} value={`${usd(sum("claimable"))} USDC`} accent hint={tx("Final roots, ready to claim", "Kesinleşmiş, çekmeye hazır")} />
        <StatCard label={tx("In review", "İncelemede")} value={`${usd(sum("inReview"))} USDC`} hint={tx("Inside the company's veto window", "Şirketin veto süresi içinde")} />
        <StatCard label={tx("Paid to date", "Bugüne kadar ödenen")} value={`${usd(sum("claimed"))} USDC`} hint={tx("Already in your wallet", "Cüzdanında")} />
        <StatCard label={tx("Stake locked", "Kilitli stake")} value={`${usd(sum("stake"))} USDC`} hint={tx("Returned after each project ends", "Her proje bitince geri ödenir")} />
      </div>

      <div className="rounded-2xl border border-ink/10 bg-paper">
        <div className="border-b border-ink/10 px-5 py-3 text-sm font-semibold">{tx("By project", "Projelere göre")}</div>
        {pools.isLoading || pos.isLoading ? (
          <p className="px-5 py-6 text-sm text-ink/55">{tx("Loading…", "Yükleniyor…")}</p>
        ) : rows.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-ink/55">
            {tx("No earnings yet.", "Henüz kazanç yok.")}{" "}
            <Link href="/explore" className="text-flame underline">
              {tx("Find a project", "Proje bul")}
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="text-left text-xs text-ink/50">
                <tr>
                  <th className="px-5 py-2 font-normal">{tx("Project", "Proje")}</th>
                  <th className="font-normal">{tx("Earned (final)", "Kazanılan (kesin)")}</th>
                  <th className="font-normal">{tx("In review", "İncelemede")}</th>
                  <th className="font-normal">{tx("Claimed", "Çekilen")}</th>
                  <th className="pr-5 text-right font-normal">{tx("Action", "İşlem")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.p.id} className="border-t border-ink/5">
                    <td className="px-5 py-3">
                      <Link href={`/work/${r.p.id}`} className="font-medium hover:text-flame">
                        {poolTitle(r.p)}
                      </Link>
                      <div className="text-xs text-ink/50">{r.p.listing?.companyName}</div>
                    </td>
                    <td>{usd(r.final)}</td>
                    <td>{usd(r.inReview)}</td>
                    <td>{usd(r.claimed)}</td>
                    <td className="py-2 pr-5 text-right">
                      {r.claimable > 0n && r.d?.mine ? (
                        <div className="inline-block">
                          <TxButton
                            label={tx(`Claim ${usd(r.claimable)}`, `${usd(r.claimable)} çek`)}
                            request={() => ({
                              address: POOL_ADDRESS as `0x${string}`,
                              abi: kalibraPoolAbi,
                              functionName: "claim",
                              args: [BigInt(r.p.id), r.final, r.d!.mine!.proof],
                            })}
                            onConfirmed={refetch}
                          />
                        </div>
                      ) : r.stake > 0n && now > 0n && now >= BigInt(r.p.closesAt) ? (
                        <div className="inline-block">
                          <TxButton
                            variant="btn-ghost"
                            label={tx(`Withdraw ${usd(r.stake)} stake`, `${usd(r.stake)} stake'i geri al`)}
                            request={() => ({
                              address: POOL_ADDRESS as `0x${string}`,
                              abi: kalibraPoolAbi,
                              functionName: "withdrawStake",
                              args: [BigInt(r.p.id)],
                            })}
                            onConfirmed={refetch}
                          />
                        </div>
                      ) : (
                        <span className="text-xs text-ink/40">{tx("Nothing to claim", "Çekilecek bir şey yok")}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="mt-4 text-xs text-ink/45">
        {tx("Anyone can rebuild every root from the published leaf lists.", "Herkes yayımlanan yaprak listelerinden her root'u yeniden hesaplayabilir.")}{" "}
        <a className="underline" href={`${EXPLORER}/address/${POOL_ADDRESS}`} target="_blank" rel="noreferrer">
          {tx("Escrow contract", "Escrow kontratı")}
        </a>
      </p>
    </>
  );
}
