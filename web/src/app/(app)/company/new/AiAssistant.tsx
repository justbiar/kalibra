"use client";

import { useEffect, useRef, useState } from "react";
import type { DraftTask } from "@/lib/sampleTasks";
import type { Listing } from "@/lib/market";
import { Icon } from "@/components/Icon";

export type AssistantProject = {
  listing: Listing;
  ratePerTask: string;
  budget: string;
  minStake: string;
  hours: string;
  tasks: DraftTask[];
};

type Msg = { role: "user" | "assistant"; content: string };

const GREETING =
  "Hi! I will help you set up your project. What do you want experts to evaluate? For example: \"our model's answers to Solidity security questions\" or \"Turkish legal Q&A\".";

/** Chat interview that ends in a project draft the company reviews and funds in the normal form. */
export function AiAssistant({ onDraft, onManual }: { onDraft: (p: AssistantProject) => void; onManual: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([{ role: "assistant", content: GREETING }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<AssistantProject | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [msgs, busy, draft]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    // The greeting is UI copy, not part of the model conversation.
    const history: Msg[] = [...msgs, { role: "user", content }];
    setMsgs(history);
    setInput("");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: history.slice(1) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setMsgs((m) => [...m, { role: "assistant", content: json.reply }]);
      if (json.done && json.project) setDraft(json.project);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-[min(70vh,44rem)] flex-col overflow-hidden rounded-2xl border border-ink/10 bg-paper">
      <div className="flex items-center justify-between border-b border-ink/10 px-5 py-3">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-violet text-white">
            <Icon name="bolt" />
          </span>
          <div>
            <div className="text-sm font-semibold">Kalibra AI</div>
            <div className="text-[11px] text-ink/50">Project assistant · you review and fund</div>
          </div>
        </div>
        <button className="text-xs text-ink/55 underline" onClick={onManual}>
          Switch to the manual form
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-5">
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                m.role === "user" ? "rounded-br-md bg-ink text-paper" : "rounded-bl-md bg-canvas"
              }`}
            >
              {m.content}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex">
            <div className="rounded-2xl rounded-bl-md bg-canvas px-4 py-2.5 text-sm text-ink/50">
              {msgs.length > 4 ? "Thinking… writing a full project can take up to a minute." : "Thinking…"}
            </div>
          </div>
        )}
        {draft && (
          <div className="space-y-3 rounded-2xl border border-violet/30 bg-violet/5 p-4">
            <div className="text-xs font-medium uppercase tracking-wider text-violet">Draft ready</div>
            <div>
              <div className="font-semibold">{draft.listing.title}</div>
              <div className="text-sm text-ink/60">
                {draft.listing.companyName || "Company name missing"} · {draft.listing.category}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Fact k="Tasks" v={`${draft.tasks.length} (${draft.tasks.filter((t) => t.honeypot).length} checks)`} />
              <Fact k="Pay / answer" v={`${draft.ratePerTask} USDC`} />
              <Fact k="Budget" v={`${draft.budget} USDC`} />
              <Fact k="Open for" v={`${draft.hours} h`} />
            </div>
            <button className="btn" onClick={() => onDraft(draft)}>
              Review and fund this project <Icon name="arrowRight" />
            </button>
            <p className="text-xs text-ink/55">You can still edit everything, including each task, before anything goes on chain.</p>
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div ref={end} />
      </div>

      <form
        className="flex gap-2 border-t border-ink/10 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <textarea
          className="field h-12 flex-1 resize-none !py-3 text-sm"
          maxLength={4000}
          value={input}
          placeholder={draft ? "Ask for changes, e.g. \"make it 15 tasks\"" : "Type your answer…"}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
        />
        <button className="btn" disabled={busy || !input.trim()} type="submit">
          Send
        </button>
      </form>
      <p className="px-4 pb-3 text-[11px] text-ink/45">
        Kalibra AI runs on a DeepSeek model through OpenRouter; your messages are sent there to draft the project. Do not paste secrets or personal data here.
      </p>
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-[11px] text-ink/50">{k}</div>
      <div className="font-medium">{v}</div>
    </div>
  );
}
