"use client";

import { GetUsdcLink } from "@/components/DemoBar";
import { quizPayload, type PayMode, type QuizDraft } from "@/lib/quiz";
import { QuizEditor, quizValid } from "./QuizEditor";
import { useTx } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { parseEventLogs, parseUnits, toHex } from "viem";
import { useConnection } from "wagmi";
import { erc20Abi, kalibraPoolAbi } from "@/lib/abi";
import { POOL_ADDRESS, USDC_ADDRESS, USDC_DECIMALS } from "@/lib/wagmi";
import { useUsdc } from "@/lib/hooks";
import { useSignedPost } from "@/lib/api";
import { redact } from "@/lib/redact";
import { honeypotCommitment, type Choice } from "@/lib/signing";
import { SAMPLE_TASKS, type DraftTask } from "@/lib/sampleTasks";
import { draftKey, type PoolDraft } from "@/lib/drafts";
import { usd, type Listing } from "@/lib/market";
import { RedactionBox } from "@/components/RedactionBox";
import { TxButton } from "@/components/TxButton";
import { ConnectButton } from "@/components/ConnectButton";
import { Icon } from "@/components/Icon";
import { Badge } from "@/components/ui";
import { AiGenerator } from "./AiGenerator";
import { AiAssistant, type AssistantProject } from "./AiAssistant";
import { ACCESS, accessOf, type Access } from "@/lib/access";
import { DEMO } from "@/lib/demo";

const STEPS = ["Project details", "Tasks", "Budget and rules", "Review and fund"] as const;
const STEPS_TR = ["Proje bilgileri", "Görevler", "Bütçe ve kurallar", "Kontrol et ve fonla"];
const CATEGORIES = ["Code review", "Smart contracts", "Reasoning", "Safety", "Writing", "Finance", "Legal", "Medical", "Other"];
const FEE_BPS = 250n;

function parse(v: string) {
  try {
    return parseUnits(v || "0", USDC_DECIMALS);
  } catch {
    return 0n;
  }
}

export default function NewProjectPage() {
  const { address } = useConnection();
  const usdc = useUsdc();
  const signedPost = useSignedPost();
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<"pick" | "manual" | "ai">("pick");
  const [fromAi, setFromAi] = useState(false);
  const [draftError, setDraftError] = useState("");

  const [listing, setListing] = useState<Listing>({
    title: "Rank model answers on Solidity security",
    companyName: DEMO ? "Demo Company" : "",
    category: "Smart contracts",
    description:
      "We are fine-tuning a code assistant for smart contract developers. For each prompt you see two model answers and pick the one that is more correct and more useful. Expect around 1 minute per task.",
    requirements: "Hands-on Solidity experience. You can spot reentrancy, access control and integer issues.",
    access: "open",
  });
  const [tasks, setTasks] = useState<DraftTask[]>(SAMPLE_TASKS);
  const [deposit, setDeposit] = useState("20");
  const [rate, setRate] = useState("1");
  const [payMode, setPayMode] = useState<PayMode>("task");
  const [quiz, setQuiz] = useState<QuizDraft | null>(null);
  const [minStake, setMinStake] = useState("2");
  const [hours, setHours] = useState("24");
  const [windowMin, setWindowMin] = useState("2");
  const saltRef = useRef("");
  const [status, setStatus] = useState("");
  const [created, setCreated] = useState<{ poolId: string; uploaded: boolean } | null>(null);
  const tx = useTx();

  const set = (k: keyof Listing) => (v: string) => setListing((l) => ({ ...l, [k]: v }));
  const honeypots = useMemo(
    () => Object.fromEntries(tasks.filter((t) => t.honeypot).map((t) => [t.id, t.honeypot as Choice])),
    [tasks],
  );
  const hits = useMemo(
    () => tasks.map((t) => redact(t.prompt).hits.length + redact(t.a).hits.length + redact(t.b).hits.length),
    [tasks],
  );
  const update = (i: number, patch: Partial<DraftTask>) => setTasks((ts) => ts.map((t, j) => (j === i ? { ...t, ...patch } : t)));

  const depositWei = parse(deposit);
  const rateWei = parse(rate);
  const fee = (depositWei * FEE_BPS) / 10_000n;
  const net = depositWei - fee;
  const paidTasks = tasks.length - Object.keys(honeypots).length;
  const coverage = rateWei > 0n ? Number(net / rateWei) : 0;
  const needsApproval = (usdc.allowance ?? 0n) < depositWei;

  const stepValid = [
    listing.title.trim() && listing.companyName.trim() && listing.description.trim(),
    tasks.length > 0 && tasks.every((t) => t.prompt.trim() && t.a.trim() && t.b.trim()) && Object.keys(honeypots).length > 0 && quizValid(quiz),
    depositWei > 0n && rateWei > 0n && Number(minStake) > 0 && Number(hours) > 0 && Number(windowMin) >= 1 && Number(windowMin) <= 10080,
    true,
  ];

  const firstInvalid = stepValid.slice(0, 3).findIndex((v) => !v);

  async function upload(poolId: string, draft: PoolDraft) {
    setStatus(tx("Project funded on chain. Sign the task upload in your wallet (free, no transaction)…", "Proje zincirde fonlandı. Görev yüklemesini cüzdanında imzala (ücretsiz, işlem yok)…"));
    try {
      const r = (s: string) => redact(s).text;
      await signedPost(`/api/pools/${poolId}/tasks`, "upload-tasks", poolId, {
        listing: draft.listing,
        ratePerTask: parse(draft.ratePerTask).toString(),
        tasks: draft.tasks.map((t) => ({ id: t.id, prompt: r(t.prompt), a: r(t.a), b: r(t.b) })),
        honeypots: draft.honeypots,
        salt: draft.salt,
        payMode: draft.payMode ?? "task",
        quiz: quizPayload(draft.quiz),
      });
      localStorage.removeItem(draftKey(poolId));
      setCreated({ poolId, uploaded: true });
    } catch (e) {
      setStatus(`${tx("Upload failed:", "Yükleme başarısız:")} ${(e as Error).message}`);
      setCreated({ poolId, uploaded: false });
    }
  }

  function applyAiDraft(p: AssistantProject) {
    setListing(p.listing);
    setTasks(p.tasks);
    setRate(p.ratePerTask);
    setPayMode(p.payMode ?? "task");
    setQuiz(p.quiz ? { questions: p.quiz.questions.map((x) => ({ prompt: x.prompt, options: [0, 1, 2, 3].map((j) => x.options[j] ?? "") })), answers: p.quiz.answers } : null);
    setDeposit(p.budget);
    setMinStake(p.minStake);
    setHours(p.hours);
    setFromAi(true);
    setMode("manual");
    setStep(STEPS.length - 1);
  }

  // A draft made elsewhere (an AI agent over MCP) opens here via /company/new?draft=<id>.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("draft");
    if (!id) return;
    fetch(`/api/drafts/${id}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || `HTTP ${r.status}`);
        applyAiDraft(json.draft);
      })
      .catch((e: Error) => setDraftError(`${tx("Could not open the draft:", "Taslak açılamadı:")} ${e.message}`));
  }, []);

  if (created) {
    return (
      <div className="mx-auto max-w-xl space-y-5 py-10 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-mint text-white">
          <Icon name="check" className="h-7 w-7" />
        </div>
        <h1 className="text-3xl font-semibold">{created.uploaded ? tx("Your project is live", "Projen yayında") : tx("Funded, tasks not uploaded yet", "Fonlandı, görevler henüz yüklenmedi")}</h1>
        <p className="text-ink/60">
          {created.uploaded
            ? tx(
                `Project #${created.poolId} is listed. ${usd(net)} USDC is locked in escrow and experts can apply now.`,
                `Proje #${created.poolId} listede. ${usd(net)} USDC escrow'da kilitli, uzmanlar şimdi başvurabilir.`,
              )
            : tx(
                `Project #${created.poolId} is funded on chain, but the task upload failed. Retry it from My projects: the draft is saved in this browser.`,
                `Proje #${created.poolId} zincirde fonlandı ama görev yüklemesi başarısız oldu. Projelerim'den tekrar dene: taslak bu tarayıcıda kayıtlı.`,
              )}
        </p>
        {!created.uploaded && status && <p className="text-sm text-flame">{status}</p>}
        <div className="flex justify-center gap-3">
          {created.uploaded && (
            <Link href={`/explore?pool=${created.poolId}`} className="btn">
              {tx("View listing", "İlanı gör")}
            </Link>
          )}
          <Link href="/company" className="btn-ghost">
            {tx("My projects", "Projelerim")}
          </Link>
        </div>
      </div>
    );
  }

  const header = (
    <>
      <Link href="/company" className="mb-3 flex items-center gap-1 text-sm text-ink/55 hover:text-ink">
        <Icon name="arrowLeft" className="h-3.5 w-3.5" /> {tx("My projects", "Projelerim")}
      </Link>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">{tx("Post a project", "Proje aç")}</h1>
    </>
  );

  if (mode === "pick") {
    return (
      <div className="mx-auto max-w-4xl">
        {header}
        {draftError && <p className="mb-4 text-sm text-red-600">{draftError}</p>}
        <p className="mb-5 text-ink/60">{tx("How do you want to set it up?", "Nasıl kurmak istersin?")}</p>
        <div className="grid gap-4 md:grid-cols-2">
          <ModeCard
            icon="bolt"
            accent
            title={tx("With Kalibra AI", "Kalibra AI ile")}
            text={tx(
              "Describe your goal in plain words. Kalibra AI asks a few questions, then drafts the listing, the tasks, the check tasks and a budget. You review everything before funding.",
              "Amacını sade bir dille anlat. Kalibra AI birkaç soru sorar, sonra ilanı, görevleri, kontrol görevlerini ve bütçeyi taslak olarak hazırlar. Fonlamadan önce hepsini kontrol edersin.",
            )}
            cta={tx("Start the interview", "Görüşmeyi başlat")}
            onClick={() => setMode("ai")}
          />
          <ModeCard
            icon="layers"
            title={tx("Manually", "Elle")}
            text={tx(
              "Fill in the details, write or paste your own tasks, mark the check tasks and set the budget yourself, step by step.",
              "Bilgileri doldur, görevlerini yaz ya da yapıştır, kontrol görevlerini işaretle ve bütçeyi adım adım kendin belirle.",
            )}
            cta={tx("Open the form", "Formu aç")}
            onClick={() => setMode("manual")}
          />
        </div>
      </div>
    );
  }

  if (mode === "ai") {
    return (
      <div className="mx-auto max-w-4xl">
        {header}
        <AiAssistant onDraft={applyAiDraft} onManual={() => setMode("manual")} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      {header}
      {fromAi && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-violet/30 bg-violet/5 px-4 py-3 text-sm">
          <Icon name="bolt" className="mt-0.5 h-4 w-4 shrink-0 text-violet" />
          <span>
            {tx(
              "Drafted by Kalibra AI. Go back through the steps to check each task, especially the check tasks and their correct answers, before you fund the project.",
              "Kalibra AI hazırladı. Projeyi fonlamadan önce adımlara dönüp her görevi, özellikle kontrol görevlerini ve doğru cevaplarını kontrol et.",
            )}
          </span>
        </div>
      )}

      <ol className="mb-8 grid grid-cols-4 gap-2">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              onClick={() => i < step && setStep(i)}
              disabled={i > step}
              className="w-full space-y-2 text-left disabled:cursor-default"
            >
              <div className={`h-1 rounded-full ${i <= step ? "bg-flame" : "bg-ink/10"}`} />
              <div className={`text-xs ${i === step ? "font-semibold text-ink" : "text-ink/50"}`}>
                {i + 1}. {tx(s, STEPS_TR[i])}
              </div>
            </button>
          </li>
        ))}
      </ol>

      <div className="space-y-6 rounded-2xl border border-ink/10 bg-paper p-6">
        {step === 0 && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tx("Project title", "Proje başlığı")}>
                <input className="field" maxLength={120} value={listing.title} onChange={(e) => set("title")(e.target.value)} />
              </Field>
              <Field label={tx("Company name", "Şirket adı")}>
                <input className="field" maxLength={80} value={listing.companyName} placeholder="Acme AI" onChange={(e) => set("companyName")(e.target.value)} />
              </Field>
            </div>
            <Field label={tx("Category", "Kategori")}>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    onClick={() => set("category")(c)}
                    className={`rounded-full border px-3 py-1 text-sm ${listing.category === c ? "border-ink bg-ink text-paper" : "border-ink/15 hover:border-ink/40"}`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </Field>
            <Field label={tx("What experts will do", "Uzmanlar ne yapacak")} hint={tx("Shown on the listing.", "İlanda gösterilir.")}>
              <textarea className="field h-32" maxLength={4000} value={listing.description} onChange={(e) => set("description")(e.target.value)} />
            </Field>
            <Field label={tx("Who should apply (optional)", "Kimler başvurmalı (isteğe bağlı)")}>
              <textarea className="field h-20" maxLength={2000} value={listing.requirements} onChange={(e) => set("requirements")(e.target.value)} />
            </Field>
            <Field label={tx("Who can join", "Kimler katılabilir")} hint={tx("Checked by Kalibra before answers are accepted.", "Cevaplar kabul edilmeden önce Kalibra kontrol eder.")}>
              <div className="grid gap-2 sm:grid-cols-3">
                {(Object.keys(ACCESS) as Access[]).map((a) => (
                  <button
                    key={a}
                    onClick={() => setListing((l) => ({ ...l, access: a }))}
                    className={`rounded-xl border p-3 text-left text-sm ${accessOf(listing) === a ? "border-ink bg-ink text-paper" : "border-ink/15 hover:border-ink/40"}`}
                  >
                    <div className="font-medium">{tx(ACCESS[a].label)}</div>
                    <div className={`mt-0.5 text-xs ${accessOf(listing) === a ? "text-paper/70" : "text-ink/55"}`}>{tx(ACCESS[a].text)}</div>
                  </button>
                ))}
              </div>
            </Field>
          </>
        )}

        {step === 1 && (
          <>
            <div className="space-y-2">
              <h2 className="font-semibold">{tx("Redaction runs in your browser", "Redaksiyon tarayıcında çalışır")}</h2>
              <p className="text-sm text-ink/55">
                {tx("Keys, tokens, emails and phone numbers are replaced before anything leaves this page. Try it:", "Anahtarlar, token'lar, e-postalar ve telefon numaraları bu sayfadan bir şey çıkmadan önce değiştirilir. Dene:")}
              </p>
              <RedactionBox />
            </div>
            <AiGenerator
              defaultBrief={[listing.description, listing.requirements].filter(Boolean).join("\n\n")}
              category={listing.category}
              onTasks={(generated, mode) =>
                setTasks((ts) => (mode === "append" ? [...ts, ...generated] : generated).map((t, i) => ({ ...t, id: `t${i + 1}` })))
              }
            />
            <div className="space-y-3 border-t border-ink/10 pt-6">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{tx("Tasks", "Görevler")}</h2>
                  <p className="text-sm text-ink/55">
                    {tx(
                      "The expert picks the better of two responses. Mark at least one task as a check task with a known answer: it is committed on chain as a hash and never shown as special.",
                      "Uzman iki cevaptan iyi olanı seçer. En az bir görevi cevabı bilinen kontrol görevi olarak işaretle: zincire hash olarak yazılır ve asla farklı gösterilmez.",
                    )}
                  </p>
                </div>
                <span className="text-xs text-ink/55">
                  {tasks.length} {tx("tasks", "görev")} · {Object.keys(honeypots).length} {tx("check tasks", "kontrol görevi")} · {hits.reduce((a, b) => a + b, 0)} {tx("redactions", "redaksiyon")}
                </span>
              </div>
              {tasks.map((t, i) => (
                <div key={t.id} className="space-y-2 rounded-xl border border-ink/10 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink/55">
                    <span className="font-medium text-ink">{tx("Task", "Görev")} {i + 1}</span>
                    <div className="flex items-center gap-3">
                      {hits[i] > 0 && <Badge tone="flame">{hits[i]} {tx("redacted on upload", "yüklemede redakte edilecek")}</Badge>}
                      <select
                        className="rounded-lg border border-ink/10 bg-white px-2 py-1"
                        value={t.honeypot}
                        onChange={(e) => update(i, { honeypot: e.target.value as DraftTask["honeypot"] })}
                      >
                        <option value="">{tx("Regular task", "Normal görev")}</option>
                        <option value="A">{tx("Check task: A is correct", "Kontrol görevi: A doğru")}</option>
                        <option value="B">{tx("Check task: B is correct", "Kontrol görevi: B doğru")}</option>
                      </select>
                      <button className="text-ink/40 hover:text-flame" aria-label={tx("Remove task", "Görevi sil")} onClick={() => setTasks((ts) => ts.filter((_, j) => j !== i))}>
                        <Icon name="close" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea className="field h-16 text-sm" placeholder={tx("Prompt", "Soru")} value={t.prompt} onChange={(e) => update(i, { prompt: e.target.value })} />
                  <div className="grid gap-2 md:grid-cols-2">
                    <textarea className="field h-24 text-sm" placeholder={tx("Response A", "Cevap A")} value={t.a} onChange={(e) => update(i, { a: e.target.value })} />
                    <textarea className="field h-24 text-sm" placeholder={tx("Response B", "Cevap B")} value={t.b} onChange={(e) => update(i, { b: e.target.value })} />
                  </div>
                </div>
              ))}
              <button
                className="btn-ghost"
                onClick={() =>
                  setTasks((ts) => [...ts, { id: `t${Math.max(0, ...ts.map((t) => Number(t.id.slice(1)) || 0)) + 1}`, prompt: "", a: "", b: "", honeypot: "" }])
                }
              >
                <Icon name="plus" /> {tx("Add task", "Görev ekle")}
              </button>
            </div>
            <QuizEditor quiz={quiz} onChange={setQuiz} />
          </>
        )}

        {step === 2 && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <NumField label={tx("Budget (USDC)", "Bütçe (USDC)")} value={deposit} onChange={setDeposit} />
              <label className="space-y-1.5">
                <span className="text-sm font-medium">{tx("Pay style", "Ödeme şekli")}</span>
                <select className="field" value={payMode} onChange={(e) => setPayMode(e.target.value as PayMode)}>
                  <option value="task">{tx("Per accepted answer", "Kabul edilen cevap başına")}</option>
                  <option value="hour">{tx("Per hour of active work", "Aktif çalışma saati başına")}</option>
                </select>
              </label>
              <NumField
                label={payMode === "hour" ? tx("Pay per hour (USDC)", "Saatlik ödeme (USDC)") : tx("Pay per accepted answer (USDC)", "Kabul edilen cevap başı ödeme (USDC)")}
                value={rate}
                onChange={setRate}
              />
              <NumField label={tx("Expert stake (USDC)", "Uzman stake'i (USDC)")} value={minStake} onChange={setMinStake} />
              <NumField label={tx("Open for (hours)", "Açık kalma süresi (saat)")} value={hours} onChange={setHours} />
              <NumField label={tx("Veto window per payout (minutes)", "Ödeme başı veto süresi (dakika)")} value={windowMin} onChange={setWindowMin} />
            </div>
            <div className="grid gap-3 rounded-xl bg-canvas p-4 text-sm sm:grid-cols-3">
              <Line k={tx("Platform fee (2.5%)", "Platform payı (%2,5)")} v={`${usd(fee)} USDC`} />
              <Line k={tx("Escrowed for experts", "Uzmanlar için escrow'da")} v={`${usd(net)} USDC`} />
              <Line
                k={tx("Covers", "Karşıladığı")}
                v={
                  payMode === "hour"
                    ? tx(`${coverage} hours of active work (each answer counts at most 10 min)`, `${coverage} saat aktif çalışma (cevap başına en fazla 10 dk)`)
                    : tx(`${coverage} paid answers (${paidTasks} regular tasks per expert)`, `${coverage} ücretli cevap (uzman başına ${paidTasks} normal görev)`)
                }
              />
            </div>
            <p className="text-xs text-ink/55">
              {tx(
                "Unused budget is refunded when you close the project after it ends. A stake is slashed into the budget when an expert fails a check task.",
                "Kullanılmayan bütçe, proje bitip kapattığında iade edilir. Uzman kontrol görevinde hata yaparsa stake'i kesilip bütçeye eklenir.",
              )}
            </p>
          </>
        )}

        {step === 3 && (
          <>
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="eyebrow">{tx("Listing", "İlan")}</div>
                <div className="text-lg font-semibold">{listing.title}</div>
                <div className="text-sm text-ink/60">
                  {listing.companyName} · {listing.category} · {tx(ACCESS[accessOf(listing)].label)}
                </div>
                <p className="line-clamp-4 text-sm text-ink/70">{listing.description}</p>
              </div>
              <div className="space-y-2 text-sm">
                <div className="eyebrow">{tx("Terms", "Koşullar")}</div>
                <Line k={tx("Deposit", "Yatırılan")} v={tx(`${deposit} USDC (${usd(net)} after fee)`, `${deposit} USDC (pay sonrası ${usd(net)})`)} />
                <Line
                  k={payMode === "hour" ? tx("Pay per hour", "Saatlik ödeme") : tx("Pay per answer", "Cevap başı ödeme")}
                  v={`${rate} USDC`}
                />
                <Line k={tx("Qualification test", "Yetkinlik testi")} v={quiz ? tx(`${quiz.questions.length} questions`, `${quiz.questions.length} soru`) : tx("none", "yok")} />
                <Line k={tx("Expert stake", "Uzman stake'i")} v={`${minStake} USDC`} />
                <Line k={tx("Open for", "Açık kalma")} v={tx(`${hours} hours`, `${hours} saat`)} />
                <Line k={tx("Tasks", "Görevler")} v={tx(`${tasks.length} (${Object.keys(honeypots).length} check tasks)`, `${tasks.length} (${Object.keys(honeypots).length} kontrol görevi)`)} />
              </div>
            </div>
            <div className="space-y-3 border-t border-ink/10 pt-5">
              <p className="text-sm text-ink/60">
                {tx(
                  `Two wallet steps: a transaction that locks ${deposit} USDC in the escrow contract, then a free signature that uploads your redacted tasks.`,
                  `İki cüzdan adımı: ${deposit} USDC'yi escrow kontratına kilitleyen bir işlem, sonra redakte edilmiş görevlerini yükleyen ücretsiz bir imza.`,
                )}{" "}
                {tx("Your USDC:", "USDC bakiyen:")} {usdc.balance !== undefined ? usd(usdc.balance) : "–"}.{" "}
                <GetUsdcLink className="text-flame underline">{tx("Get test USDC", "Test USDC'si al")}</GetUsdcLink>
              </p>
              {firstInvalid >= 0 ? (
                <p className="text-sm text-flame">
                  {tx(`Fix step ${firstInvalid + 1} (${STEPS[firstInvalid]}) before funding.`, `Fonlamadan önce ${firstInvalid + 1}. adımı (${STEPS_TR[firstInvalid]}) düzelt.`)}{" "}
                  <button className="underline" onClick={() => setStep(firstInvalid)}>
                    {tx("Go there", "Oraya git")}
                  </button>
                </p>
              ) : !address ? (
                <ConnectButton />
              ) : needsApproval ? (
                <TxButton
                  label={tx(`Approve ${deposit} USDC`, `${deposit} USDC onayla`)}
                  disabled={!POOL_ADDRESS || depositWei === 0n}
                  request={() => ({ address: USDC_ADDRESS, abi: erc20Abi, functionName: "approve", args: [POOL_ADDRESS as `0x${string}`, depositWei] })}
                  onConfirmed={() => usdc.refetch()}
                />
              ) : (
                <TxButton
                  label={tx(`Fund project with ${deposit} USDC`, `Projeyi ${deposit} USDC ile fonla`)}
                  disabled={!POOL_ADDRESS || depositWei === 0n}
                  request={() => {
                    saltRef.current = toHex(crypto.getRandomValues(new Uint8Array(16)));
                    return {
                      address: POOL_ADDRESS as `0x${string}`,
                      abi: kalibraPoolAbi,
                      functionName: "createPool",
                      args: [
                        depositWei,
                        parse(minStake),
                        BigInt(Math.floor(Date.now() / 1000) + Math.round(Number(hours) * 3600)),
                        BigInt(Math.round(Number(windowMin) * 60)),
                        honeypotCommitment(honeypots, saltRef.current),
                        "",
                      ],
                    };
                  }}
                  onConfirmed={(receipt) => {
                    usdc.refetch();
                    const ev = parseEventLogs({ abi: kalibraPoolAbi, logs: receipt.logs, eventName: "PoolCreated" })[0];
                    if (!ev) return setStatus(tx("Funded, but the PoolCreated event was not found in the receipt.", "Fonlandı ama makbuzda PoolCreated olayı bulunamadı."));
                    const poolId = ev.args.poolId.toString();
                    const draft: PoolDraft = { listing, tasks, honeypots, salt: saltRef.current, ratePerTask: rate, payMode, quiz };
                    localStorage.setItem(draftKey(poolId), JSON.stringify(draft));
                    upload(poolId, draft);
                  }}
                />
              )}
              {status && <p className="text-sm text-flame">{status}</p>}
            </div>
          </>
        )}
      </div>

      <div className="mt-5 flex justify-between">
        <button className="btn-ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
          <Icon name="arrowLeft" /> {tx("Back", "Geri")}
        </button>
        {step < STEPS.length - 1 && (
          <button className="btn" disabled={!stepValid[step]} onClick={() => setStep((s) => s + 1)}>
            {tx("Continue", "Devam")} <Icon name="arrowRight" />
          </button>
        )}
      </div>
      {step === 1 && !stepValid[1] && (
        <p className="mt-2 text-right text-xs text-ink/50">{tx("Fill every prompt and response, and mark at least one check task.", "Her soruyu ve cevabı doldur, en az bir kontrol görevi işaretle.")}</p>
      )}
    </div>
  );
}

function ModeCard({
  icon,
  title,
  text,
  cta,
  onClick,
  accent = false,
}: {
  icon: "bolt" | "layers";
  title: string;
  text: string;
  cta: string;
  onClick: () => void;
  accent?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`group flex flex-col gap-4 rounded-2xl border p-6 text-left transition hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-18px_rgba(0,0,0,0.35)] ${
        accent ? "border-violet/40 bg-violet/5" : "border-ink/10 bg-paper"
      }`}
    >
      <span className={`grid h-11 w-11 place-items-center rounded-xl text-white ${accent ? "bg-violet" : "bg-ink"}`}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="space-y-1.5">
        <div className="text-lg font-semibold">{title}</div>
        <p className="text-sm leading-relaxed text-ink/60">{text}</p>
      </div>
      <span className={`mt-auto inline-flex items-center gap-1.5 text-sm font-medium ${accent ? "text-violet" : "text-ink"}`}>
        {cta} <Icon name="arrowRight" className="h-4 w-4 transition group-hover:translate-x-0.5" />
      </span>
    </button>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-ink/50">{hint}</span>}
    </label>
  );
}

function NumField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <input className="field" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3 sm:block">
      <div className="text-xs text-ink/50">{k}</div>
      <div className="font-medium">{v}</div>
    </div>
  );
}
