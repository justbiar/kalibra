"use client";

import { useState } from "react";
import { quizPayload } from "@/lib/quiz";
import { DomainCard } from "./DomainCard";
import { useTx } from "@/lib/i18n";
import Link from "next/link";
import { useConnection } from "wagmi";
import { kalibraPoolAbi } from "@/lib/abi";
import { EXPLORER, POOL_ADDRESS, USDC_DECIMALS } from "@/lib/wagmi";
import { useSignedPost } from "@/lib/api";
import { redact } from "@/lib/redact";
import { useNow } from "@/lib/useNow";
import { loadDraft, draftKey } from "@/lib/drafts";
import { poolStatus, poolTitle, timeLeft, usd, usePoolList, type PoolSummary } from "@/lib/market";
import { formatUnits, parseUnits } from "viem";
import { Badge, Empty, PageHeader, Progress, StatCard } from "@/components/ui";
import { ConnectButton } from "@/components/ConnectButton";
import { Icon } from "@/components/Icon";
import { TxButton } from "@/components/TxButton";

export default function CompanyPage() {
  const { address } = useConnection();
  const pools = usePoolList();
  const now = useNow();
  const tx = useTx();

  const newBtn = (
    <Link href="/company/new" className="btn">
      <Icon name="plus" /> {tx("Post a project", "Proje aç")}
    </Link>
  );
  if (!address) {
    return (
      <>
        <PageHeader title={tx("My projects", "Projelerim")} action={newBtn} />
        <Empty title={tx("Connect your company wallet", "Şirket cüzdanını bağla")} action={<ConnectButton />}>
          {tx("Projects are owned by the wallet that funded them.", "Projeler, bütçesini yatıran cüzdana aittir.")}
        </Empty>
      </>
    );
  }

  const mine = (pools.data ?? []).filter((p) => p.company.toLowerCase() === address.toLowerCase());
  const total = (k: "budget" | "claimed") => mine.reduce((s, p) => s + BigInt(p[k]), 0n);

  return (
    <>
      <PageHeader
        title={tx("My projects", "Projelerim")}
        sub={tx("Settle answers into payouts, veto a wrong payout, and close finished projects.", "Cevapları ödemeye dönüştür, yanlış ödemeyi veto et, biten projeleri kapat.")}
        action={newBtn}
      />
      <DomainCard address={address} />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={tx("Projects", "Projeler")} value={mine.length} />
        <StatCard label={tx("In escrow", "Escrow'da")} value={`${usd(total("budget"))} USDC`} />
        <StatCard label={tx("Claimed by experts", "Uzmanların çektiği")} value={`${usd(total("claimed"))} USDC`} />
        <StatCard label={tx("Experts working", "Çalışan uzman")} value={mine.reduce((s, p) => s + p.experts, 0)} />
      </div>
      {pools.isLoading ? (
        <p className="text-sm text-ink/55">Loading…</p>
      ) : mine.length === 0 ? (
        <Empty title={tx("No projects yet", "Henüz proje yok")} action={newBtn}>
          {tx("Write your tasks, hide a few check tasks, and lock the budget in escrow. Experts can apply right after.", "Görevlerini yaz, birkaç gizli kontrol görevi ekle ve bütçeyi escrow'a kilitle. Uzmanlar hemen başvurabilir.")}
        </Empty>
      ) : (
        <div className="space-y-3">
          {mine.map((p) => (
            <ProjectRow key={p.id} p={p} now={now} onChange={() => pools.refetch()} />
          ))}
        </div>
      )}
      <p className="mt-6 text-xs text-ink/45">
        {tx("Escrow contract:", "Escrow kontratı:")}{" "}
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
  const tx = useTx();
  const status = poolStatus(p, now);
  const budget = BigInt(p.budget);
  const claimed = BigInt(p.claimed);
  const canClose = !p.closed && now > 0n && now >= BigInt(p.closesAt);
  const draft = !p.listing ? loadDraft(p.id) : null;
  const [files, setFiles] = useState<{ csv: string; json: string } | null>(null);

  async function exportAnswers() {
    setBusy(true);
    setMsg(tx("Sign in your wallet to download this project's answers…", "Bu projenin cevaplarını indirmek için cüzdanında imzala…"));
    try {
      const r = await signedPost<AnswerExport>(`/api/pools/${p.id}/export`, "export-answers", p.id, {});
      const json = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: "application/json" }));
      const csv = URL.createObjectURL(new Blob([toCsv(r)], { type: "text/csv" }));
      setFiles({ csv, json });
      setMsg(
        tx(
          `${r.answers.length} answers ready. Recompute any payout leaf from these rows before the veto window ends.`,
          `${r.answers.length} cevap hazır. Veto süresi bitmeden her ödeme yaprağını bu satırlardan yeniden hesaplayabilirsin.`,
        ),
      );
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function settle() {
    setBusy(true);
    setMsg(tx("Sign in your wallet. The operator then posts the payout root on chain…", "Cüzdanında imzala. Sonra operatör ödeme kökünü zincire yazar…"));
    try {
      const r = await signedPost<{ epoch: number; total: string; postTx: string; paidAnswers: number; slashes: unknown[] }>(
        `/api/pools/${p.id}/settle`,
        "settle",
        p.id,
        {},
      );
      setMsg(
        tx(
          `Epoch ${r.epoch}: ${r.paidAnswers} answers paid, ${r.slashes.length} expert(s) slashed, ${usd(r.total)} USDC cumulative.`,
          `Dönem ${r.epoch}: ${r.paidAnswers} cevap ödendi, ${r.slashes.length} uzmandan kesinti, toplam ${usd(r.total)} USDC.`,
        ),
      );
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
    setMsg(tx("Sign the task upload in your wallet…", "Görev yüklemesini cüzdanında imzala…"));
    try {
      const r = (s: string) => redact(s).text;
      await signedPost(`/api/pools/${p.id}/tasks`, "upload-tasks", p.id, {
        listing: draft.listing,
        ratePerTask: parseUnits(draft.ratePerTask || "0", USDC_DECIMALS).toString(),
        tasks: draft.tasks.map((t) => ({ id: t.id, prompt: r(t.prompt), a: r(t.a), b: r(t.b) })),
        honeypots: draft.honeypots,
        salt: draft.salt,
        payMode: draft.payMode ?? "task",
        quiz: quizPayload(draft.quiz),
      });
      localStorage.removeItem(draftKey(p.id));
      setMsg(tx("Tasks uploaded. The project is now listed.", "Görevler yüklendi. Proje artık listede."));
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
            {status.label && <Badge tone={status.tone}>{tx(status.label)}</Badge>}
            {p.hasPendingRoot && <Badge tone="warn">{tx("Payout in veto window", "Ödeme veto süresinde")}</Badge>}
            {!p.listing && <Badge tone="flame">{tx("Tasks not uploaded", "Görevler yüklenmedi")}</Badge>}
          </div>
          <div className="text-sm text-ink/55">
            #{p.id} · {p.listing?.category ?? tx("unlisted", "listelenmedi")} · {usd(p.ratePerTask)} {p.payMode === "hour" ? tx("USDC / hour", "USDC / saat") : tx("USDC / answer", "USDC / cevap")} · {tx(timeLeft(p.endTime, now))}
          </div>
        </div>
        {p.listing && (
          <Link href={`/explore?pool=${p.id}`} className="flex items-center gap-1 text-sm text-ink/55 hover:text-ink">
            {tx("View listing", "İlanı gör")} <Icon name="arrowRight" className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Mini k={tx("Budget left", "Kalan bütçe")} v={`${usd(budget)} USDC`} />
        <Mini k={tx("Claimed", "Çekilen")} v={`${usd(claimed)} USDC`} />
        <Mini k={tx("Experts", "Uzmanlar")} v={String(p.experts)} />
        <Mini k={tx("Tasks", "Görevler")} v={String(p.taskCount)} />
      </div>
      <Progress value={Number(claimed)} max={Number(budget + claimed)} />

      <div className="flex flex-wrap items-start gap-3 border-t border-ink/10 pt-4">
        {!p.listing && draft && (
          <button className="btn" disabled={busy} onClick={upload}>
            {tx("Upload tasks", "Görevleri yükle")}
          </button>
        )}
        {!p.listing && !draft && <span className="text-xs text-ink/50">{tx("The task draft for this project is not in this browser.", "Bu projenin görev taslağı bu tarayıcıda değil.")}</span>}
        {p.listing && !p.closed && (
          <button className="btn-ghost" disabled={busy} onClick={settle}>
            {tx("Settle answers and post payout", "Cevapları puanla ve ödemeyi yaz")}
          </button>
        )}
        {p.hasPendingRoot && p.vetoes < 2 && (
          <TxButton
            variant="btn-dark"
            label={tx(`Veto pending payout (${2 - p.vetoes} left)`, `Bekleyen ödemeyi veto et (${2 - p.vetoes} hak)`)}
            request={() => ({ address: POOL_ADDRESS as `0x${string}`, abi: kalibraPoolAbi, functionName: "vetoRoot", args: [BigInt(p.id)] })}
            onConfirmed={onChange}
          />
        )}
        {canClose && (
          <TxButton
            variant="btn-ghost"
            label={tx("Close and refund leftover", "Kapat ve kalanı iade al")}
            request={() => ({ address: POOL_ADDRESS as `0x${string}`, abi: kalibraPoolAbi, functionName: "closePool", args: [BigInt(p.id)] })}
            onConfirmed={onChange}
          />
        )}
        {p.listing && (
          <button className="btn-ghost" disabled={busy} onClick={exportAnswers}>
            {tx("Download answers", "Cevapları indir")}
          </button>
        )}
        {files && (
          <span className="flex gap-3 self-center text-sm">
            <a className="underline" href={files.csv} download={`kalibra-pool-${p.id}-answers.csv`}>
              CSV
            </a>
            <a className="underline" href={files.json} download={`kalibra-pool-${p.id}-answers.json`}>
              JSON
            </a>
          </span>
        )}
        <a className="ml-auto self-center text-xs text-ink/50 underline" href={`/api/pools/${p.id}/payouts`} target="_blank" rel="noreferrer">
          {tx("Published leaf lists", "Yayımlanan yaprak listeleri")}
        </a>
      </div>
      {msg && <p className="break-all text-xs text-ink/65">{msg}</p>}
    </div>
  );
}

type AnswerExport = {
  tasks: { id: string; prompt: string; a: string; b: string; gold: string | null }[];
  answers: {
    expert: string;
    taskId: string;
    choice: string;
    check: boolean;
    correct: boolean | null;
    activeMs: number;
    claimedMs: number;
    answeredAt: number;
    fromBlock: string | null;
    toBlock: string | null;
    epoch: number | null;
    paid: boolean | null;
    reason: string | null;
    earned: string;
  }[];
};

/** One row per answer, with the task text next to it, ready for a spreadsheet or a training pipeline. */
function toCsv(r: AnswerExport) {
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const tasks = new Map(r.tasks.map((t) => [t.id, t]));
  const head = ["expert", "task_id", "prompt", "option_a", "option_b", "choice", "check_task", "correct", "active_seconds", "browser_seconds", "from_block", "to_block", "answered_at", "epoch", "paid", "reason", "earned_usdc"];
  const lines = r.answers.map((a) => {
    const t = tasks.get(a.taskId);
    return [
      a.expert,
      a.taskId,
      t?.prompt,
      t?.a,
      t?.b,
      a.choice,
      a.check,
      a.correct,
      (a.activeMs / 1000).toFixed(1),
      (a.claimedMs / 1000).toFixed(1),
      a.fromBlock,
      a.toBlock,
      new Date(a.answeredAt).toISOString(),
      a.epoch,
      a.paid,
      a.reason,
      formatUnits(BigInt(a.earned), USDC_DECIMALS),
    ]
      .map(cell)
      .join(",");
  });
  return [head.join(","), ...lines].join("\n");
}

function Mini({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-xs text-ink/50">{k}</div>
      <div className="font-medium">{v}</div>
    </div>
  );
}
