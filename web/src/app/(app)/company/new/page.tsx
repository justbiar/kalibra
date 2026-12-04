"use client";

import { GetUsdcLink } from "@/components/DemoBar";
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
  const [minStake, setMinStake] = useState("2");
  const [hours, setHours] = useState("24");
  const [windowMin, setWindowMin] = useState("2");
  const saltRef = useRef("");
  const [status, setStatus] = useState("");
  const [created, setCreated] = useState<{ poolId: string; uploaded: boolean } | null>(null);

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
    tasks.length > 0 && tasks.every((t) => t.prompt.trim() && t.a.trim() && t.b.trim()) && Object.keys(honeypots).length > 0,
    depositWei > 0n && rateWei > 0n && Number(minStake) > 0 && Number(hours) > 0 && Number(windowMin) >= 1 && Number(windowMin) <= 10080,
    true,
  ];

  const firstInvalid = stepValid.slice(0, 3).findIndex((v) => !v);

  async function upload(poolId: string, draft: PoolDraft) {
    setStatus("Project funded on chain. Sign the task upload in your wallet (free, no transaction)…");
    try {
      const r = (s: string) => redact(s).text;
      await signedPost(`/api/pools/${poolId}/tasks`, "upload-tasks", poolId, {
        listing: draft.listing,
        ratePerTask: parse(draft.ratePerTask).toString(),
        tasks: draft.tasks.map((t) => ({ id: t.id, prompt: r(t.prompt), a: r(t.a), b: r(t.b) })),
        honeypots: draft.honeypots,
        salt: draft.salt,
      });
      localStorage.removeItem(draftKey(poolId));
      setCreated({ poolId, uploaded: true });
    } catch (e) {
      setStatus(`Upload failed: ${(e as Error).message}`);
      setCreated({ poolId, uploaded: false });
    }
  }

  function applyAiDraft(p: AssistantProject) {
    setListing(p.listing);
    setTasks(p.tasks);
    setRate(p.ratePerTask);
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
      .catch((e: Error) => setDraftError(`Could not open the draft: ${e.message}`));
  }, []);

  if (created) {
    return (
      <div className="mx-auto max-w-xl space-y-5 py-10 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-mint text-white">
          <Icon name="check" className="h-7 w-7" />
        </div>
        <h1 className="text-3xl font-semibold">{created.uploaded ? "Your project is live" : "Funded, tasks not uploaded yet"}</h1>
        <p className="text-ink/60">
          {created.uploaded
            ? `Project #${created.poolId} is listed. ${usd(net)} USDC is locked in escrow and experts can apply now.`
            : `Project #${created.poolId} is funded on chain, but the task upload failed. Retry it from My projects: the draft is saved in this browser.`}
        </p>
        {!created.uploaded && status && <p className="text-sm text-flame">{status}</p>}
        <div className="flex justify-center gap-3">
          {created.uploaded && (
            <Link href={`/explore?pool=${created.poolId}`} className="btn">
              View listing
            </Link>
          )}
          <Link href="/company" className="btn-ghost">
            My projects
          </Link>
        </div>
      </div>
    );
  }

  const header = (
    <>
      <Link href="/company" className="mb-3 flex items-center gap-1 text-sm text-ink/55 hover:text-ink">
        <Icon name="arrowLeft" className="h-3.5 w-3.5" /> My projects
      </Link>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">Post a project</h1>
    </>
  );

  if (mode === "pick") {
    return (
      <div className="mx-auto max-w-4xl">
        {header}
        {draftError && <p className="mb-4 text-sm text-red-600">{draftError}</p>}
        <p className="mb-5 text-ink/60">How do you want to set it up?</p>
        <div className="grid gap-4 md:grid-cols-2">
          <ModeCard
            icon="bolt"
            accent
            title="With Kalibra AI"
            text="Describe your goal in plain words. Kalibra AI asks a few questions, then drafts the listing, the tasks, the check tasks and a budget. You review everything before funding."
            cta="Start the interview"
            onClick={() => setMode("ai")}
          />
          <ModeCard
            icon="layers"
            title="Manually"
            text="Fill in the details, write or paste your own tasks, mark the check tasks and set the budget yourself, step by step."
            cta="Open the form"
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
            Drafted by Kalibra AI. Go back through the steps to check each task, especially the check tasks and their
            correct answers, before you fund the project.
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
                {i + 1}. {s}
              </div>
            </button>
          </li>
        ))}
      </ol>

      <div className="space-y-6 rounded-2xl border border-ink/10 bg-paper p-6">
        {step === 0 && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Project title">
                <input className="field" maxLength={120} value={listing.title} onChange={(e) => set("title")(e.target.value)} />
              </Field>
              <Field label="Company name">
                <input className="field" maxLength={80} value={listing.companyName} placeholder="Acme AI" onChange={(e) => set("companyName")(e.target.value)} />
              </Field>
            </div>
            <Field label="Category">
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
            <Field label="What experts will do" hint="Shown on the listing.">
              <textarea className="field h-32" maxLength={4000} value={listing.description} onChange={(e) => set("description")(e.target.value)} />
            </Field>
            <Field label="Who should apply (optional)">
              <textarea className="field h-20" maxLength={2000} value={listing.requirements} onChange={(e) => set("requirements")(e.target.value)} />
            </Field>
            <Field label="Who can join" hint="Checked by Kalibra before answers are accepted.">
              <div className="grid gap-2 sm:grid-cols-3">
                {(Object.keys(ACCESS) as Access[]).map((a) => (
                  <button
                    key={a}
                    onClick={() => setListing((l) => ({ ...l, access: a }))}
                    className={`rounded-xl border p-3 text-left text-sm ${accessOf(listing) === a ? "border-ink bg-ink text-paper" : "border-ink/15 hover:border-ink/40"}`}
                  >
                    <div className="font-medium">{ACCESS[a].label}</div>
                    <div className={`mt-0.5 text-xs ${accessOf(listing) === a ? "text-paper/70" : "text-ink/55"}`}>{ACCESS[a].text}</div>
                  </button>
                ))}
              </div>
            </Field>
          </>
        )}

        {step === 1 && (
          <>
            <div className="space-y-2">
              <h2 className="font-semibold">Redaction runs in your browser</h2>
              <p className="text-sm text-ink/55">
                Keys, tokens, emails and phone numbers are replaced before anything leaves this page. Try it:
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
                  <h2 className="font-semibold">Tasks</h2>
                  <p className="text-sm text-ink/55">
                    The expert picks the better of two responses. Mark at least one task as a check task with a known answer: it is
                    committed on chain as a hash and never shown as special.
                  </p>
                </div>
                <span className="text-xs text-ink/55">
                  {tasks.length} tasks · {Object.keys(honeypots).length} check tasks · {hits.reduce((a, b) => a + b, 0)} redactions
                </span>
              </div>
              {tasks.map((t, i) => (
                <div key={t.id} className="space-y-2 rounded-xl border border-ink/10 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink/55">
                    <span className="font-medium text-ink">Task {i + 1}</span>
                    <div className="flex items-center gap-3">
                      {hits[i] > 0 && <Badge tone="flame">{hits[i]} redacted on upload</Badge>}
                      <select
                        className="rounded-lg border border-ink/10 bg-white px-2 py-1"
                        value={t.honeypot}
                        onChange={(e) => update(i, { honeypot: e.target.value as DraftTask["honeypot"] })}
                      >
                        <option value="">Regular task</option>
                        <option value="A">Check task: A is correct</option>
                        <option value="B">Check task: B is correct</option>
                      </select>
                      <button className="text-ink/40 hover:text-flame" aria-label="Remove task" onClick={() => setTasks((ts) => ts.filter((_, j) => j !== i))}>
                        <Icon name="close" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea className="field h-16 text-sm" placeholder="Prompt" value={t.prompt} onChange={(e) => update(i, { prompt: e.target.value })} />
                  <div className="grid gap-2 md:grid-cols-2">
                    <textarea className="field h-24 text-sm" placeholder="Response A" value={t.a} onChange={(e) => update(i, { a: e.target.value })} />
                    <textarea className="field h-24 text-sm" placeholder="Response B" value={t.b} onChange={(e) => update(i, { b: e.target.value })} />
                  </div>
                </div>
              ))}
              <button
                className="btn-ghost"
                onClick={() =>
                  setTasks((ts) => [...ts, { id: `t${Math.max(0, ...ts.map((t) => Number(t.id.slice(1)) || 0)) + 1}`, prompt: "", a: "", b: "", honeypot: "" }])
                }
              >
                <Icon name="plus" /> Add task
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <NumField label="Budget (USDC)" value={deposit} onChange={setDeposit} />
              <NumField label="Pay per accepted answer (USDC)" value={rate} onChange={setRate} />
              <NumField label="Expert stake (USDC)" value={minStake} onChange={setMinStake} />
              <NumField label="Open for (hours)" value={hours} onChange={setHours} />
              <NumField label="Veto window per payout (minutes)" value={windowMin} onChange={setWindowMin} />
            </div>
            <div className="grid gap-3 rounded-xl bg-canvas p-4 text-sm sm:grid-cols-3">
              <Line k="Platform fee (2.5%)" v={`${usd(fee)} USDC`} />
              <Line k="Escrowed for experts" v={`${usd(net)} USDC`} />
              <Line k="Covers" v={`${coverage} paid answers (${paidTasks} regular tasks per expert)`} />
            </div>
            <p className="text-xs text-ink/55">
              Unused budget is refunded when you close the project after it ends. A stake is slashed into the budget when an expert
              fails a check task.
            </p>
          </>
        )}

        {step === 3 && (
          <>
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="eyebrow">Listing</div>
                <div className="text-lg font-semibold">{listing.title}</div>
                <div className="text-sm text-ink/60">
                  {listing.companyName} · {listing.category} · {ACCESS[accessOf(listing)].label}
                </div>
                <p className="line-clamp-4 text-sm text-ink/70">{listing.description}</p>
              </div>
              <div className="space-y-2 text-sm">
                <div className="eyebrow">Terms</div>
                <Line k="Deposit" v={`${deposit} USDC (${usd(net)} after fee)`} />
                <Line k="Pay per answer" v={`${rate} USDC`} />
                <Line k="Expert stake" v={`${minStake} USDC`} />
                <Line k="Open for" v={`${hours} hours`} />
                <Line k="Tasks" v={`${tasks.length} (${Object.keys(honeypots).length} check tasks)`} />
              </div>
            </div>
            <div className="space-y-3 border-t border-ink/10 pt-5">
              <p className="text-sm text-ink/60">
                Two wallet steps: a transaction that locks {deposit} USDC in the escrow contract, then a free signature that uploads your
                redacted tasks. Your USDC: {usdc.balance !== undefined ? usd(usdc.balance) : "–"}.{" "}
                <GetUsdcLink className="text-flame underline">Get test USDC</GetUsdcLink>
              </p>
              {firstInvalid >= 0 ? (
                <p className="text-sm text-flame">
                  Fix step {firstInvalid + 1} ({STEPS[firstInvalid]}) before funding.{" "}
                  <button className="underline" onClick={() => setStep(firstInvalid)}>
                    Go there
                  </button>
                </p>
              ) : !address ? (
                <ConnectButton />
              ) : needsApproval ? (
                <TxButton
                  label={`Approve ${deposit} USDC`}
                  disabled={!POOL_ADDRESS || depositWei === 0n}
                  request={() => ({ address: USDC_ADDRESS, abi: erc20Abi, functionName: "approve", args: [POOL_ADDRESS as `0x${string}`, depositWei] })}
                  onConfirmed={() => usdc.refetch()}
                />
              ) : (
                <TxButton
                  label={`Fund project with ${deposit} USDC`}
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
                    if (!ev) return setStatus("Funded, but the PoolCreated event was not found in the receipt.");
                    const poolId = ev.args.poolId.toString();
                    const draft: PoolDraft = { listing, tasks, honeypots, salt: saltRef.current, ratePerTask: rate };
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
          <Icon name="arrowLeft" /> Back
        </button>
        {step < STEPS.length - 1 && (
          <button className="btn" disabled={!stepValid[step]} onClick={() => setStep((s) => s + 1)}>
            Continue <Icon name="arrowRight" />
          </button>
        )}
      </div>
      {step === 1 && !stepValid[1] && (
        <p className="mt-2 text-right text-xs text-ink/50">Fill every prompt and response, and mark at least one check task.</p>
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
