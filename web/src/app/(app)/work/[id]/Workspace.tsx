"use client";

import { useEffect, useMemo, useState } from "react";
import { HOURLY_CAP_MS_PER_TASK } from "@/lib/quiz";
import { useTx } from "@/lib/i18n";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useConnection, useReadContract } from "wagmi";
import { kalibraPoolAbi } from "@/lib/abi";
import { EXPLORER, POOL_ADDRESS } from "@/lib/wagmi";
import { getJson, useSignedPost } from "@/lib/api";
import { useActiveTime } from "@/lib/useActiveTime";
import { useNow } from "@/lib/useNow";
import { poolStatus, timeLeft, usd, usePoolList, type PayoutRes, type TasksRes } from "@/lib/market";
import { answersTree, type Choice } from "@/lib/signing";
import { Badge, Empty, Progress, StatCard } from "@/components/ui";
import { ConnectButton } from "@/components/ConnectButton";
import { Icon } from "@/components/Icon";
import { TxButton } from "@/components/TxButton";
import { DEMO } from "@/lib/demo";

type Draft = Record<string, { choice: Choice; activeMs: number }>;

export function Workspace({ id }: { id: string }) {
  const valid = /^\d+$/.test(id);
  const poolId = valid ? BigInt(id) : 0n;
  const { address } = useConnection();
  const signedPost = useSignedPost();
  const now = useNow(1000);
  const pools = usePoolList();
  const pool = pools.data?.find((p) => p.id === id);

  const [draft, setDraft] = useState<Draft>({});
  const [msg, setMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const tasksQ = useQuery({
    queryKey: ["tasks", id, address],
    queryFn: () => getJson<TasksRes>(`/api/pools/${id}/tasks?address=${address}`),
    enabled: Boolean(address) && valid,
  });
  const payoutQ = useQuery({
    queryKey: ["payouts", id, address],
    queryFn: () => getJson<PayoutRes>(`/api/pools/${id}/payouts?address=${address}`),
    enabled: Boolean(address) && valid,
    refetchInterval: 15_000,
  });
  const claimed = useReadContract({
    address: POOL_ADDRESS as `0x${string}`,
    abi: kalibraPoolAbi,
    functionName: "claimedOf",
    args: [poolId, address!],
    query: { enabled: Boolean(address && POOL_ADDRESS) && valid },
  });

  const data = tasksQ.data;
  const todo = useMemo(() => (data?.tasks ?? []).filter((t) => !data?.answers[t.id] && !draft[t.id]), [data, draft]);
  const current = todo[0];
  const hourly = data?.payMode === "hour";
  const [paused, setPaused] = useState(false);
  const activeMs = useActiveTime(current?.id ?? "done", paused);
  const status = pool ? poolStatus(pool, now) : null;
  const open = status?.tone === "open";

  const tx = useTx();
  const pick = (c: Choice) => current && open && !paused && setDraft((d) => ({ ...d, [current.id]: { choice: c, activeMs } }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return;
      if (e.key === "1" || e.key.toLowerCase() === "a") pick("A");
      if (e.key === "2" || e.key.toLowerCase() === "b") pick("B");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!valid) return <Empty title={tx("Unknown project", "Bilinmeyen proje")} />;
  if (!address) {
    return (
      <Empty title={tx("Connect your wallet", "Cüzdanını bağla")} action={<ConnectButton />}>
        {tx("Your workspace opens after you connect the wallet you staked with.", "Çalışma alanın, stake ettiğin cüzdanı bağlayınca açılır.")}
      </Empty>
    );
  }
  const error = (tasksQ.error || payoutQ.error)?.message;
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!data) return <p className="text-sm text-ink/55">{tx("Loading workspace…", "Çalışma alanı yükleniyor…")}</p>;
  if (!data.staked && Object.keys(data.answers).length === 0) {
    return (
      <Empty
        title={tx("You have not joined this project", "Bu projeye katılmadın")}
        action={
          <Link href={`/explore?pool=${id}`} className="btn">
            {tx("View project and apply", "Projeyi gör ve başvur")}
          </Link>
        }
      >
        {tx("Complete the application (profile and stake) to unlock its tasks.", "Görevleri açmak için başvuruyu (profil ve stake) tamamla.")}
      </Empty>
    );
  }

  const total = data.tasks.length;
  const answeredCount = Object.keys(data.answers).length;
  const draftCount = Object.keys(draft).length;
  const done = answeredCount + draftCount;
  const taskById = Object.fromEntries(data.tasks.map((t) => [t.id, t]));

  const cumulative = BigInt(payoutQ.data?.mine?.cumulative ?? "0");
  const claimedAmt = claimed.data ?? 0n;
  const claimable = cumulative > claimedAmt ? cumulative - claimedAmt : 0n;
  const pending = payoutQ.data?.pending;
  const pendingMine = pending
    ? BigInt(payoutQ.data?.epochs.find((e) => e.root === pending.root)?.values.find((v) => v[1].toLowerCase() === address.toLowerCase())?.[2] ?? "0")
    : 0n;
  const inReview = pendingMine > cumulative ? pendingMine - cumulative : 0n;

  const refresh = () => {
    tasksQ.refetch();
    payoutQ.refetch();
    claimed.refetch();
  };

  async function submit() {
    setSubmitting(true);
    setMsg(tx("Sign your answers in the wallet. Signing is free and sends no transaction.", "Cevaplarını cüzdanında imzala. İmza ücretsizdir, işlem göndermez."));
    try {
      // The wallet signs the root of the batch; the contract can check that signature if a honeypot answer is wrong.
      const answersRoot = answersTree(draft).root;
      const r = await signedPost<{ accepted: number; clamped?: boolean }>(`/api/pools/${id}/answers`, "submit-answers", id, { answersRoot }, { answers: draft });
      setMsg(
        tx(
          `${r.accepted} answer(s) submitted. They are paid in the next settlement, which you or the company can trigger.`,
          `${r.accepted} cevap gönderildi. Bir sonraki ödemede ödenir; ödemeyi sen ya da şirket başlatabilir.`,
        ) +
          (r.clamped
            ? tx(
                " The active time was more than the server clock saw pass, so it was cut to the real time.",
                " Aktif süre, sunucu saatinin ölçtüğü gerçek süreden fazlaydı; gerçek süreye indirildi.",
              )
            : ""),
      );
      setDraft({});
      refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link href="/work" className="flex items-center gap-1 text-sm text-ink/55 hover:text-ink">
            <Icon name="arrowLeft" className="h-3.5 w-3.5" /> {tx("My work", "İşlerim")}
          </Link>
          <h1 className="text-2xl font-semibold">{data.listing?.title ?? `${tx("Project", "Proje")} #${id}`}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink/55">
            {data.listing?.companyName} · {usd(data.ratePerTask)}{" "}
            {data.payMode === "hour"
              ? tx("USDC per hour of active work", "USDC / aktif çalışma saati")
              : tx("USDC per accepted answer", "USDC / kabul edilen cevap")}
            {status?.label && <Badge tone={status.tone}>{tx(status.label)}</Badge>}
            {pool && open && <Badge>{tx(timeLeft(pool.endTime, now))}</Badge>}
          </div>
        </div>
        <div className="w-full max-w-xs space-y-1.5">
          <div className="flex justify-between text-xs text-ink/55">
            <span>
              {tx(`${done} of ${total} tasks done`, `${total} görevden ${done} tamam`)}
            </span>
            <span className="font-mono">{tx("active", "aktif")} {(activeMs / 1000).toFixed(0)}s</span>
          </div>
          <Progress value={done} max={total} />
        </div>
      </div>

      {hourly && open && (
        <Timesheet
          ms={[...Object.values(data.answers).filter((a) => a.epoch === undefined), ...Object.values(draft)].reduce(
            (s, a) => s + Math.min(a.activeMs, HOURLY_CAP_MS_PER_TASK),
            Math.min(activeMs, HOURLY_CAP_MS_PER_TASK),
          )}
          rate={data.ratePerTask}
          paused={paused}
          onToggle={() => setPaused((v) => !v)}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-4">
          {current && open ? (
            <div className="overflow-hidden rounded-2xl border border-ink/10 bg-paper">
              <div className="flex items-center justify-between border-b border-ink/10 px-5 py-3 text-xs text-ink/55">
                <span>
                  {tx(`Task ${total - todo.length + 1} of ${total}`, `Görev ${total - todo.length + 1} / ${total}`)}
                </span>
                <span>{tx("Which response is better?", "Hangi cevap daha iyi?")}</span>
              </div>
              <div className="space-y-5 p-5">
                <div className="rounded-xl bg-canvas p-4">
                  <div className="eyebrow mb-2">{tx("Prompt", "Soru")}</div>
                  <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{current.prompt}</p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {(["A", "B"] as const).map((c, i) => (
                    <button
                      key={c}
                      onClick={() => pick(c)}
                      className="group flex flex-col rounded-xl border-2 border-ink/10 bg-white p-4 text-left transition hover:border-flame"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-sm font-semibold">{tx("Response", "Cevap")} {c}</span>
                        <kbd className="rounded border border-ink/15 px-1.5 font-mono text-[11px] text-ink/50">{i + 1}</kbd>
                      </div>
                      <p className="flex-1 whitespace-pre-wrap text-sm leading-relaxed text-ink/80">{c === "A" ? current.a : current.b}</p>
                      <span className="mt-4 rounded-full bg-ink/5 py-2 text-center text-sm font-medium transition group-hover:bg-flame group-hover:text-white">
                        {tx(`${c} is better`, `${c} daha iyi`)}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="text-xs text-ink/45">{tx("Shortcuts: 1 or A, 2 or B. Take your time: answers under 3 active seconds are not paid.", "Kısayollar: 1 ya da A, 2 ya da B. Acele etme: 3 aktif saniyenin altındaki cevaplar ödenmez.")}</p>
              </div>
            </div>
          ) : (
            <Empty title={open ? tx("All tasks done", "Tüm görevler bitti") : tx("This project is no longer accepting answers", "Bu proje artık cevap almıyor")}>
              {draftCount > 0
                ? tx("Submit your answers to have them counted in the next payout.", "Bir sonraki ödemede sayılması için cevaplarını gönder.")
                : open
                  ? tx("Your answers are in. Earnings show up here once the project settles an epoch.", "Cevapların alındı. Proje bir dönemi kapatınca kazancın burada görünür.")
                  : tx("Earnings from settled epochs stay claimable below.", "Kapanan dönemlerin kazancı aşağıda çekilebilir durumda kalır.")}
            </Empty>
          )}

          {data.staked && pool && pool.company.toLowerCase() !== address?.toLowerCase() && Object.values(data.answers).some((a) => a.epoch === undefined) && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-flame/30 bg-flame/5 p-4 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{DEMO ? tx("Demo: settle this sample project yourself", "Demo: bu örnek projenin ödemesini kendin başlat") : tx("Settle your answers", "Cevaplarının ödemesini başlat")}</div>
                <div className="text-xs text-ink/60">
                  {tx(
                    `Any expert in the project can trigger settlement, so your pay never waits on the company. The operator grades the answers and posts the payout root; you claim after the ${Math.round(pool.challengeWindow / 60) || 1} min veto window.`,
                    `Projedeki her uzman ödemeyi başlatabilir, böylece ödemen şirketi beklemez. Operatör cevapları puanlar ve ödeme kökünü yazar; ${Math.round(pool.challengeWindow / 60) || 1} dk veto süresinden sonra çekersin.`,
                  )}
                </div>
              </div>
              <button
                className="btn"
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  setMsg(tx("Settling: the operator posts the payout root on chain…", "Ödeme başlatılıyor: operatör ödeme kökünü zincire yazıyor…"));
                  try {
                    const r = await signedPost<{ epoch: number; total: string; paidAnswers: number }>(`/api/pools/${id}/settle`, "settle", id, {});
                    setMsg(
                      tx(
                        `Epoch ${r.epoch}: ${r.paidAnswers} answer(s) paid. Claim below once the veto window ends.`,
                        `Dönem ${r.epoch}: ${r.paidAnswers} cevap ödendi. Veto süresi bitince aşağıdan çek.`,
                      ),
                    );
                    tasksQ.refetch();
                    payoutQ.refetch();
                  } catch (e) {
                    setMsg((e as Error).message);
                  } finally {
                    setSubmitting(false);
                  }
                }}
              >
                {submitting ? tx("Settling…", "Başlatılıyor…") : tx("Settle now", "Ödemeyi şimdi başlat")}
              </button>
            </div>
          )}

          {answeredCount > 0 && (
            <div className="rounded-2xl border border-ink/10 bg-paper">
              <div className="border-b border-ink/10 px-5 py-3 text-sm font-semibold">{tx("Submitted answers", "Gönderilen cevaplar")}</div>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-ink/50">
                  <tr>
                    <th className="px-5 py-2 font-normal">{tx("Task", "Görev")}</th>
                    <th className="font-normal">{tx("Choice", "Seçim")}</th>
                    <th className="font-normal">{tx("Active", "Aktif")}</th>
                    <th className="pr-5 font-normal">{tx("Status", "Durum")}</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(data.answers).map(([taskId, a]) => (
                    <tr key={taskId} className="border-t border-ink/5">
                      <td className="max-w-[16rem] truncate px-5 py-2 text-ink/75">{taskById[taskId]?.prompt ?? taskId}</td>
                      <td>{a.choice}</td>
                      <td className="font-mono text-xs">{(a.activeMs / 1000).toFixed(1)}s</td>
                      <td className="pr-5">
                        {a.epoch === undefined ? (
                          <span className="whitespace-nowrap"><Badge>{tx("Awaiting settlement", "Ödeme bekliyor")}</Badge></span>
                        ) : a.paid ? (
                          <span className="whitespace-nowrap"><Badge tone="open">{tx("Paid · epoch", "Ödendi · dönem")} {a.epoch}</Badge></span>
                        ) : (
                          <div className="py-1">
                            <span className="whitespace-nowrap">
                              <Badge tone="flame">{a.reason === "wrong answer on a check task" ? tx("Check task · wrong", "Kontrol görevi · yanlış") : tx("Not paid", "Ödenmedi")}</Badge>
                            </span>
                            {a.reason && <div className="mt-1 text-xs text-ink/55">{tx(a.reason)}</div>}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="space-y-3 rounded-2xl border border-ink/10 bg-paper p-5">
            <div className="text-sm font-semibold">{tx("This session", "Bu oturum")}</div>
            {draftCount === 0 ? (
              <p className="text-sm text-ink/55">{tx("Pick a response to start. Answers are collected here and signed together.", "Başlamak için bir cevap seç. Cevaplar burada toplanır ve birlikte imzalanır.")}</p>
            ) : (
              <ul className="max-h-48 space-y-1.5 overflow-y-auto text-sm">
                {Object.entries(draft).map(([taskId, d]) => (
                  <li key={taskId} className="flex items-center gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-flame text-xs font-semibold text-white">{d.choice}</span>
                    <span className="min-w-0 flex-1 truncate text-ink/70">{taskById[taskId]?.prompt}</span>
                    <button
                      className="text-xs text-ink/40 hover:text-ink"
                      aria-label={tx("Undo answer", "Cevabı geri al")}
                      onClick={() =>
                        setDraft((x) => {
                          const { [taskId]: _removed, ...rest } = x;
                          void _removed;
                          return rest;
                        })
                      }
                    >
                      <Icon name="close" className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button className="btn w-full" disabled={draftCount === 0 || submitting || !open} onClick={submit}>
              {submitting
                ? tx("Submitting…", "Gönderiliyor…")
                : tx(`Sign and submit ${draftCount || ""} answer${draftCount === 1 ? "" : "s"}`, `${draftCount || ""} cevabı imzala ve gönder`)}
            </button>
            {msg && <p className="text-xs text-ink/60">{msg}</p>}
          </div>

          <div className="space-y-3">
            <StatCard label={tx("Claimable now", "Şimdi çekilebilir")} value={`${usd(claimable)} USDC`} accent={claimable > 0n} />
            <div className="grid grid-cols-2 gap-3">
              <StatCard label={tx("In review", "İncelemede")} value={usd(inReview)} />
              <StatCard label={tx("Claimed", "Çekilen")} value={usd(claimedAmt)} />
            </div>
            {pending && inReview > 0n && (
              <p className="text-xs text-ink/55">
                {tx(
                  `The company can veto the latest payout until ${new Date(pending.finalizesAt * 1000).toLocaleTimeString()}. After that you can claim it.`,
                  `Şirket son ödemeyi ${new Date(pending.finalizesAt * 1000).toLocaleTimeString()} saatine kadar veto edebilir. Sonra çekebilirsin.`,
                )}
              </p>
            )}
            {claimable > 0n && payoutQ.data?.mine && (
              <TxButton
                full
                label={tx(`Claim ${usd(claimable)} USDC`, `${usd(claimable)} USDC çek`)}
                request={() => ({
                  address: POOL_ADDRESS as `0x${string}`,
                  abi: kalibraPoolAbi,
                  functionName: "claim",
                  args: [poolId, cumulative, payoutQ.data!.mine!.proof],
                })}
                onConfirmed={refresh}
              />
            )}
          </div>

          <div className="space-y-2 rounded-2xl bg-ink p-5 text-sm text-paper/80">
            <div className="font-semibold text-paper">{tx("Guidelines", "Yönergeler")}</div>
            <p>{tx("Judge accuracy first, then clarity. Some tasks have a known answer and check your attention.", "Önce doğruluğa, sonra açıklığa bak. Bazı görevlerin cevabı bilinir ve dikkatini ölçer.")}</p>
            <p>
              {tx(
                "A wrong answer on a check task is not paid. If your accuracy on check tasks falls below 80%, you lose the epoch's pay and part of your stake. Data you see was redacted in the company's browser before upload.",
                "Kontrol görevine yanlış cevap ödenmez. Kontrol görevlerindeki isabetin %80'in altına düşerse o dönemin ödemesini ve stake'inin bir kısmını kaybedersin. Gördüğün veri yüklemeden önce şirketin tarayıcısında redakte edildi.",
              )}
            </p>
            <a className="flex items-center gap-1 text-xs text-paper/60 underline" href={`${EXPLORER}/address/${POOL_ADDRESS}`} target="_blank" rel="noreferrer">
              {tx("Escrow contract", "Escrow kontratı")} <Icon name="external" className="h-3 w-3" />
            </a>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Hourly projects: verified active time not yet settled, the pay it adds up to, and a pause switch. */
function Timesheet({ ms, rate, paused, onToggle }: { ms: number; rate: string; paused: boolean; onToggle: () => void }) {
  const tx = useTx();
  const sec = Math.floor(ms / 1000);
  const clock = [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map((n) => String(n).padStart(2, "0")).join(":");
  const earned = (Number(rate) / 1e6) * (ms / 3_600_000);
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-violet/30 bg-paper px-5 py-4">
      <div>
        <div className="eyebrow">{tx("Timesheet · not settled yet", "Zaman çizelgesi · henüz ödenmedi")}</div>
        <div className="font-mono text-3xl font-semibold tabular-nums">{clock}</div>
        <div className="text-xs text-ink/55">
          {tx(
            `≈ ${earned.toFixed(2)} USDC. Only active time counts: tab visible, input in the last 30 s, at most 10 min per answer.`,
            `≈ ${earned.toFixed(2)} USDC. Sadece aktif süre sayılır: sekme açık, son 30 sn içinde hareket, cevap başına en fazla 10 dk.`,
          )}
        </div>
      </div>
      <button className={paused ? "btn" : "btn-ghost"} onClick={onToggle}>
        {paused ? tx("Resume", "Devam et") : tx("Pause", "Duraklat")}
      </button>
    </div>
  );
}
