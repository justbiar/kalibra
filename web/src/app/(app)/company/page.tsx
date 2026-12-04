"use client";

import { useState } from "react";
import Link from "next/link";
import { useConnection } from "wagmi";
import { kalibraPoolAbi } from "@/lib/abi";
import { EXPLORER, POOL_ADDRESS, USDC_DECIMALS } from "@/lib/wagmi";
import { useSignedPost } from "@/lib/api";
import { redact } from "@/lib/redact";
import { useNow } from "@/lib/useNow";
import { loadDraft, draftKey } from "@/lib/drafts";
import { poolStatus, poolTitle, timeLeft, usd, usePoolList, type PoolSummary } from "@/lib/market";
import { parseUnits } from "viem";
import { Badge, Empty, PageHeader, Progress, StatCard } from "@/components/ui";
import { ConnectButton } from "@/components/ConnectButton";
import { Icon } from "@/components/Icon";
import { TxButton } from "@/components/TxButton";

export default function CompanyPage() {
  const { address } = useConnection();
  const pools = usePoolList();
  const now = useNow();

  const newBtn = (
    <Link href="/company/new" className="btn">
      <Icon name="plus" /> Post a project
    </Link>
  );
  if (!address) {
    return (
      <>
        <PageHeader title="My projects" action={newBtn} />
        <Empty title="Connect your company wallet" action={<ConnectButton />}>
          Projects are owned by the wallet that funded them.
        </Empty>
      </>
    );
  }

  const mine = (pools.data ?? []).filter((p) => p.company.toLowerCase() === address.toLowerCase());
  const total = (k: "budget" | "claimed") => mine.reduce((s, p) => s + BigInt(p[k]), 0n);

  return (
    <>
      <PageHeader title="My projects" sub="Settle answers into payouts, veto a wrong payout, and close finished projects." action={newBtn} />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Projects" value={mine.length} />
        <StatCard label="In escrow" value={`${usd(total("budget"))} USDC`} />
        <StatCard label="Claimed by experts" value={`${usd(total("claimed"))} USDC`} />
        <StatCard label="Experts working" value={mine.reduce((s, p) => s + p.experts, 0)} />
      </div>
      {pools.isLoading ? (
        <p className="text-sm text-ink/55">Loading…</p>
      ) : mine.length === 0 ? (
        <Empty title="No projects yet" action={newBtn}>
          Write your tasks, hide a few check tasks, and lock the budget in escrow. Experts can apply right after.
        </Empty>
      ) : (
        <div className="space-y-3">
          {mine.map((p) => (
            <ProjectRow key={p.id} p={p} now={now} onChange={() => pools.refetch()} />
          ))}
        </div>
      )}
      <p className="mt-6 text-xs text-ink/45">
        Escrow contract:{" "}
        <a className="underline" href={`${EXPLORER}/address/${POOL_ADDRESS}`} target="_blank" rel="noreferrer">
          {POOL_ADDRESS}
        </a>
      </p>
    </>
  );
}

function ProjectRow({ p, now, onChange }: { p: PoolSummary; now: bigint; onChange: () => void }) {
  const signedPost = useSignedPost();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const status = poolStatus(p, now);
  const budget = BigInt(p.budget);
  const claimed = BigInt(p.claimed);
  const canClose = !p.closed && now > 0n && now >= BigInt(p.closesAt);
  const draft = !p.listing ? loadDraft(p.id) : null;

  async function settle() {
    setBusy(true);
    setMsg("Sign in your wallet. The operator then posts the payout root on chain…");
    try {
      const r = await signedPost<{ epoch: number; total: string; postTx: string; paidAnswers: number; slashes: unknown[] }>(
        `/api/pools/${p.id}/settle`,
        "settle",
        p.id,
        {},
      );
      setMsg(`Epoch ${r.epoch}: ${r.paidAnswers} answers paid, ${r.slashes.length} expert(s) slashed, ${usd(r.total)} USDC cumulative.`);
      onChange();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function upload() {
    if (!draft) return;
    setBusy(true);
    setMsg("Sign the task upload in your wallet…");
    try {
      const r = (s: string) => redact(s).text;
      await signedPost(`/api/pools/${p.id}/tasks`, "upload-tasks", p.id, {
        listing: draft.listing,
        ratePerTask: parseUnits(draft.ratePerTask || "0", USDC_DECIMALS).toString(),
        tasks: draft.tasks.map((t) => ({ id: t.id, prompt: r(t.prompt), a: r(t.a), b: r(t.b) })),
        honeypots: draft.honeypots,
        salt: draft.salt,
      });
      localStorage.removeItem(draftKey(p.id));
      setMsg("Tasks uploaded. The project is now listed.");
      onChange();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-ink/10 bg-paper p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-semibold">{poolTitle(p)}</span>
            {status.label && <Badge tone={status.tone}>{status.label}</Badge>}
            {p.hasPendingRoot && <Badge tone="warn">Payout in veto window</Badge>}
            {!p.listing && <Badge tone="flame">Tasks not uploaded</Badge>}
          </div>
          <div className="text-sm text-ink/55">
            #{p.id} · {p.listing?.category ?? "unlisted"} · {usd(p.ratePerTask)} USDC / answer · {timeLeft(p.endTime, now)}
          </div>
        </div>
        {p.listing && (
          <Link href={`/explore?pool=${p.id}`} className="flex items-center gap-1 text-sm text-ink/55 hover:text-ink">
            View listing <Icon name="arrowRight" className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Mini k="Budget left" v={`${usd(budget)} USDC`} />
        <Mini k="Claimed" v={`${usd(claimed)} USDC`} />
        <Mini k="Experts" v={String(p.experts)} />
        <Mini k="Tasks" v={String(p.taskCount)} />
      </div>
      <Progress value={Number(claimed)} max={Number(budget + claimed)} />

      <div className="flex flex-wrap items-start gap-3 border-t border-ink/10 pt-4">
        {!p.listing && draft && (
          <button className="btn" disabled={busy} onClick={upload}>
            Upload tasks
          </button>
        )}
        {!p.listing && !draft && <span className="text-xs text-ink/50">The task draft for this project is not in this browser.</span>}
        {p.listing && !p.closed && (
          <button className="btn-ghost" disabled={busy} onClick={settle}>
            Settle answers and post payout
          </button>
        )}
        {p.hasPendingRoot && p.vetoes < 2 && (
          <TxButton
            variant="btn-dark"
            label={`Veto pending payout (${2 - p.vetoes} left)`}
            request={() => ({ address: POOL_ADDRESS as `0x${string}`, abi: kalibraPoolAbi, functionName: "vetoRoot", args: [BigInt(p.id)] })}
            onConfirmed={onChange}
          />
        )}
        {canClose && (
          <TxButton
            variant="btn-ghost"
            label="Close and refund leftover"
            request={() => ({ address: POOL_ADDRESS as `0x${string}`, abi: kalibraPoolAbi, functionName: "closePool", args: [BigInt(p.id)] })}
            onConfirmed={onChange}
          />
        )}
        <a className="ml-auto self-center text-xs text-ink/50 underline" href={`/api/pools/${p.id}/payouts`} target="_blank" rel="noreferrer">
          Published leaf lists
        </a>
      </div>
      {msg && <p className="break-all text-xs text-ink/65">{msg}</p>}
    </div>
  );
}

function Mini({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-xs text-ink/50">{k}</div>
      <div className="font-medium">{v}</div>
    </div>
  );
}
