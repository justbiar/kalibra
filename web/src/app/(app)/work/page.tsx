"use client";

import { useState } from "react";
import { useTx } from "@/lib/i18n";
import { CompanyAvatar } from "@/components/CompanyAvatar";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { getJson } from "@/lib/api";
import { useNow } from "@/lib/useNow";
import { poolStatus, poolTitle, timeLeft, usd, useMyPositions, usePoolList, type PoolSummary, type TasksRes } from "@/lib/market";
import { Badge, Empty, PageHeader, Progress } from "@/components/ui";
import { ConnectButton } from "@/components/ConnectButton";
import { Icon } from "@/components/Icon";

export default function WorkPage() {
  const { address } = useConnection();
  const pools = usePoolList();
  const ids = (pools.data ?? []).map((p) => p.id);
  const pos = useMyPositions(ids);
  const now = useNow();
  const [tab, setTab] = useState<"active" | "past">("active");
  const tx = useTx();

  if (!address) {
    return (
      <>
        <PageHeader title={tx("My work", "İşlerim")} />
        <Empty title={tx("Connect your wallet", "Cüzdanını bağla")} action={<ConnectButton />}>
          {tx("Projects you joined show up here.", "Katıldığın projeler burada görünür.")}
        </Empty>
      </>
    );
  }

  const joined = (pools.data ?? []).filter((p) => pos.byId[p.id]?.stake > 0n || pos.byId[p.id]?.claimed > 0n);
  const active = joined.filter((p) => poolStatus(p, now).tone === "open");
  const past = joined.filter((p) => poolStatus(p, now).tone !== "open");
  const rows = tab === "active" ? active : past;

  return (
    <>
      <PageHeader title={tx("My work", "İşlerim")} sub={tx("Projects you staked into. Open one to work through its tasks.", "Stake ettiğin projeler. Görevlerini yapmak için birini aç.")} />
      <div className="mb-5 flex gap-1 border-b border-ink/10">
        {(
          [
            ["active", `${tx("Active", "Aktif")} (${active.length})`],
            ["past", `${tx("Finished", "Biten")} (${past.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm transition ${tab === k ? "border-flame font-medium text-ink" : "border-transparent text-ink/55 hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {pools.isLoading || pos.isLoading ? (
        <p className="text-sm text-ink/55">{tx("Loading your projects…", "Projelerin yükleniyor…")}</p>
      ) : rows.length === 0 ? (
        <Empty
          title={tab === "active" ? tx("No active projects", "Aktif proje yok") : tx("Nothing finished yet", "Henüz biten proje yok")}
          action={
            <Link href="/explore" className="btn">
              {tx("Explore projects", "Projeleri keşfet")}
            </Link>
          }
        >
          {tx("Find a project, complete the 3-step application and your tasks appear here.", "Bir proje bul, 3 adımlık başvuruyu tamamla; görevlerin burada görünür.")}
        </Empty>
      ) : (
        <div className="space-y-3">
          {rows.map((p) => (
            <WorkRow key={p.id} p={p} address={address} now={now} stake={pos.byId[p.id].stake} />
          ))}
        </div>
      )}
    </>
  );
}

function WorkRow({ p, address, now, stake }: { p: PoolSummary; address: string; now: bigint; stake: bigint }) {
  const tasks = useQuery({
    queryKey: ["tasks", p.id, address],
    queryFn: () => getJson<TasksRes>(`/api/pools/${p.id}/tasks?address=${address}`),
  });
  const total = tasks.data?.tasks.length ?? p.taskCount;
  const answered = Object.keys(tasks.data?.answers ?? {}).length;
  const status = poolStatus(p, now);
  const tx = useTx();
  return (
    <Link
      href={`/work/${p.id}`}
      className="flex flex-wrap items-center gap-5 rounded-2xl border border-ink/10 bg-paper p-5 transition hover:border-ink/30"
    >
      <CompanyAvatar name={p.listing?.companyName} company={p.company} className="h-11 w-11" />
      <div className="min-w-[12rem] flex-1">
        <div className="flex items-center gap-2">
          <span className="font-semibold">{poolTitle(p)}</span>
          {status.label && <Badge tone={status.tone}>{tx(status.label)}</Badge>}
        </div>
        <div className="text-sm text-ink/55">
          {p.listing?.companyName} · {usd(p.ratePerTask)} {p.payMode === "hour" ? tx("USDC / hour", "USDC / saat") : tx("USDC / answer", "USDC / cevap")} · {tx(timeLeft(p.endTime, now))}
        </div>
      </div>
      <div className="w-48 space-y-1.5">
        <div className="flex justify-between text-xs text-ink/55">
          <span>
            {tx(`${answered} of ${total} tasks`, `${total} görevden ${answered}`)}
          </span>
          <span>{tx("stake", "stake")} {usd(stake)}</span>
        </div>
        <Progress value={answered} max={total} />
      </div>
      <span className="btn-ghost !py-2">
        {tx("Open workspace", "Çalışma alanını aç")} <Icon name="arrowRight" />
      </span>
    </Link>
  );
}
