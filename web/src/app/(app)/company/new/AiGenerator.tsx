"use client";

import { useState } from "react";
import { useConnection } from "wagmi";
import { useSignedPost } from "@/lib/api";
import type { DraftTask } from "@/lib/sampleTasks";
import { Icon } from "@/components/Icon";

type Result = { model: string; tasks: DraftTask[]; remainingToday: number };

/** Lets Claude draft the task set from the project brief. The company reviews every task before funding. */
export function AiGenerator({
  defaultBrief,
  category,
  onTasks,
}: {
  defaultBrief: string;
  category: string;
  onTasks: (tasks: DraftTask[], mode: "replace" | "append") => void;
}) {
  const { address } = useConnection();
  const signedPost = useSignedPost();
  const [brief, setBrief] = useState(defaultBrief);
  const [count, setCount] = useState(8);
  const [checks, setChecks] = useState(2);
  const [language, setLanguage] = useState("English");
  const [mode, setMode] = useState<"replace" | "append">("replace");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function generate() {
    setBusy(true);
    setMsg("Sign the request in your wallet (free). Then Claude writes the tasks, which takes up to a minute…");
    try {
      const r = await signedPost<Result>("/api/generate-tasks", "generate-tasks", "0", {
        brief: brief.trim(),
        category,
        language,
        count,
        checks,
      });
      onTasks(r.tasks, mode);
      setMsg(`${r.tasks.length} tasks drafted by ${r.model}. Review and edit them below. ${r.remainingToday} generation(s) left today.`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-violet/30 bg-violet/5 p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-violet text-white">
          <Icon name="bolt" />
        </span>
        <div>
          <h2 className="font-semibold">Draft tasks with Claude</h2>
          <p className="text-sm text-ink/60">
            Describe what you want evaluated and how many tasks you need. Claude writes the prompts, the response pairs and the
            check tasks with their correct answers. Nothing is final until you fund the project.
          </p>
        </div>
      </div>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">What should experts evaluate?</span>
        <textarea className="field h-24 text-sm" maxLength={3000} value={brief} onChange={(e) => setBrief(e.target.value)} />
      </label>
      <div className="grid gap-4 sm:grid-cols-4">
        <label className="space-y-1.5">
          <span className="text-sm font-medium">Regular tasks: {count}</span>
          <input type="range" min={1} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-full accent-[var(--color-violet)]" />
        </label>
        <label className="space-y-1.5">
          <span className="text-sm font-medium">Check tasks: {checks}</span>
          <input type="range" min={1} max={5} value={checks} onChange={(e) => setChecks(Number(e.target.value))} className="w-full accent-[var(--color-violet)]" />
        </label>
        <label className="space-y-1.5">
          <span className="text-sm font-medium">Language</span>
          <select className="field !py-2 text-sm" value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option>English</option>
            <option>Turkish</option>
          </select>
        </label>
        <label className="space-y-1.5">
          <span className="text-sm font-medium">Current tasks</span>
          <select className="field !py-2 text-sm" value={mode} onChange={(e) => setMode(e.target.value as "replace" | "append")}>
            <option value="replace">Replace them</option>
            <option value="append">Keep and add</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="inline-flex items-center gap-2 rounded-full bg-violet px-5 py-2.5 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-40"
          disabled={!address || busy || brief.trim().length < 20}
          onClick={generate}
        >
          <Icon name="bolt" />
          {busy ? "Generating…" : `Generate ${count + checks} tasks`}
        </button>
        {!address && <span className="text-xs text-ink/55">Connect a wallet to use the generator.</span>}
        {msg && <span className="text-xs text-ink/65">{msg}</span>}
      </div>
      <p className="text-[11px] text-ink/45">
        Your brief is sent to Anthropic&apos;s API to draft the tasks. Generated text still goes through browser redaction before upload.
      </p>
    </div>
  );
}
