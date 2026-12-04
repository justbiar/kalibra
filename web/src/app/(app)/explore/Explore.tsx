"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useNow } from "@/lib/useNow";
import { poolStatus, timeLeft, usd, usePoolList, type PoolSummary } from "@/lib/market";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { ApplyPanel } from "./ApplyPanel";
import { ACCESS, accessOf } from "@/lib/access";

export function Explore() {
  const pools = usePoolList();
  const now = useNow();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [openOnly, setOpenOnly] = useState(true);

  const listed = useMemo(() => (pools.data ?? []).filter((p) => p.listing), [pools.data]);
  const categories = useMemo(() => ["All", ...new Set(listed.map((p) => p.listing!.category))], [listed]);
  const shown = listed.filter((p) => {
    const l = p.listing!;
    if (cat !== "All" && l.category !== cat) return false;
    if (openOnly && now > 0n && poolStatus(p, now).tone !== "open") return false;
    const text = `${l.title} ${l.companyName} ${l.category} ${l.description}`.toLowerCase();
    return text.includes(q.trim().toLowerCase());
  });

  const selectedId = params.get("pool");
  const selected = selectedId ? (pools.data ?? []).find((p) => p.id === selectedId) : undefined;
  const select = (id: string | null) => router.replace(id ? `${pathname}?pool=${id}` : pathname, { scroll: false });

  return (
    <>
      <PageHeader
        title="Explore projects"
        sub="Paid expert review work. Every budget is locked in escrow on Avalanche before the project is listed."
        action={
          <Link href="/company/new" className="btn-ghost">
            <Icon name="plus" /> Post a project
          </Link>
        }
      />

      <div className="mb-6 space-y-3">
        <label className="flex items-center gap-2 rounded-2xl border border-ink/10 bg-paper px-4 py-2.5 focus-within:border-flame">
          <Icon name="search" className="h-4 w-4 text-ink/40" />
          <input
            className="w-full bg-transparent text-sm outline-none"
            placeholder="Search by title, company or skill"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              className={`rounded-full border px-3 py-1 text-xs transition ${cat === c ? "border-ink bg-ink text-paper" : "border-ink/15 text-ink/70 hover:border-ink/40"}`}
            >
              {c}
            </button>
          ))}
          <span className="mx-1 h-4 w-px bg-ink/15" />
          <label className="flex cursor-pointer items-center gap-2 text-xs text-ink/70">
            <input type="checkbox" className="accent-[var(--color-flame)]" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />
            Open for applications only
          </label>
        </div>
      </div>

      {pools.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-52 animate-pulse rounded-2xl bg-paper" />
          ))}
        </div>
      ) : pools.error ? (
        <p className="text-sm text-red-600">Could not load projects: {pools.error.message}</p>
      ) : shown.length === 0 ? (
        <Empty
          title={listed.length === 0 ? "No projects yet" : "Nothing matches these filters"}
          action={
            listed.length === 0 ? (
              <Link href="/company/new" className="btn">
                Post the first project
              </Link>
            ) : undefined
          }
        >
          {listed.length === 0
            ? "Companies post a project by locking a USDC budget on chain and uploading redacted tasks."
            : "Try another category, or include projects that are no longer open."}
        </Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((p) => (
            <ProjectCard key={p.id} p={p} now={now} active={p.id === selectedId} onClick={() => select(p.id)} />
          ))}
        </div>
      )}

      {selected && <ApplyPanel pool={selected} onClose={() => select(null)} />}
    </>
  );
}

function ProjectCard({ p, now, active, onClick }: { p: PoolSummary; now: bigint; active: boolean; onClick: () => void }) {
  const l = p.listing!;
  const status = poolStatus(p, now);
  return (
    <button
      onClick={onClick}
      className={`group flex flex-col rounded-2xl border bg-paper p-5 text-left transition hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-18px_rgba(0,0,0,0.35)] ${
        active ? "border-flame" : "border-ink/10"
      }`}
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-sm font-semibold text-paper">
            {l.companyName.slice(0, 1).toUpperCase()}
          </span>
          <span className="text-sm text-ink/65">{l.companyName}</span>
        </div>
        {status.label && <Badge tone={status.tone}>{status.label}</Badge>}
      </div>
      <h3 className="mb-1 line-clamp-2 text-lg font-semibold leading-snug group-hover:text-flame">{l.title}</h3>
      <p className="mb-4 line-clamp-2 text-sm text-ink/60">{l.description}</p>
      <div className="mt-auto space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="violet">{l.category}</Badge>
          {accessOf(l) !== "open" && <Badge tone="warn">{ACCESS[accessOf(l)].short}</Badge>}
          <Badge>
            <Icon name="shield" className="h-3 w-3" /> {usd(p.budget)} USDC escrowed
          </Badge>
        </div>
        <div className="flex items-end justify-between border-t border-ink/10 pt-3">
          <div>
            <span className="text-xl font-semibold">{usd(p.ratePerTask)}</span>
            <span className="text-sm text-ink/55"> USDC / answer</span>
          </div>
          <div className="text-right text-xs text-ink/55">
            {p.taskCount} tasks · {p.experts} expert{p.experts === 1 ? "" : "s"}
            <br />
            {timeLeft(p.endTime, now)}
          </div>
        </div>
      </div>
    </button>
  );
}
