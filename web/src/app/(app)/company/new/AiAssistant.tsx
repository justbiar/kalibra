"use client";

import { useEffect, useRef, useState } from "react";
import type { PayMode, QuizDraft } from "@/lib/quiz";
import { useTx } from "@/lib/i18n";
import type { DraftTask } from "@/lib/sampleTasks";
import type { Listing } from "@/lib/market";
import { Icon } from "@/components/Icon";

export type AssistantProject = {
  listing: Listing;
  ratePerTask: string;
  payMode: PayMode;
  quiz: QuizDraft | null;
  budget: string;
  minStake: string;
  hours: string;
  tasks: DraftTask[];
};

type Msg = { role: "user" | "assistant"; content: string };

const GREETING =
  "Hi! I will help you set up your project. What do you want experts to evaluate? For example: \"our model's answers to Solidity security questions\" or \"Turkish legal Q&A\".";
const GREETING_TR =
  "Merhaba! Projeni kurmana yardım edeceğim. Uzmanların neyi değerlendirmesini istiyorsun? Örneğin: \"modelimizin Solidity güvenlik sorularına cevapları\" ya da \"Türkçe hukuk soru-cevap\".";

/** Chat interview that ends in a project draft the company reviews and funds in the normal form. */
export function AiAssistant({ onDraft, onManual }: { onDraft: (p: AssistantProject) => void; onManual: () => void }) {
  const tx = useTx();
  const [msgs, setMsgs] = useState<Msg[]>(() => [{ role: "assistant", content: tx(GREETING, GREETING_TR) }]);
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
            <div className="text-[11px] text-ink/50">{tx("Project assistant · you review and fund", "Proje asistanı · sen kontrol edip fonlarsın")}</div>
          </div>
        </div>
        <button className="text-xs text-ink/55 underline" onClick={onManual}>
          {tx("Switch to the manual form", "Elle doldurma formuna geç")}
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
              {msgs.length > 4 ? tx("Thinking… writing a full project can take up to a minute.", "Düşünüyor… tam bir proje yazmak bir dakikayı bulabilir.") : tx("Thinking…", "Düşünüyor…")}
            </div>
          </div>
        )}
        {draft && (
          <div className="space-y-3 rounded-2xl border border-violet/30 bg-violet/5 p-4">
            <div className="text-xs font-medium uppercase tracking-wider text-violet">{tx("Draft ready", "Taslak hazır")}</div>
            <div>
              <div className="font-semibold">{draft.listing.title}</div>
              <div className="text-sm text-ink/60">
                {draft.listing.companyName || tx("Company name missing", "Şirket adı eksik")} · {draft.listing.category}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Fact k={tx("Tasks", "Görevler")} v={`${draft.tasks.length} (${draft.tasks.filter((t) => t.honeypot).length} ${tx("checks", "kontrol")})`} />
              <Fact
                k={draft.payMode === "hour" ? tx("Pay / hour", "Ödeme / saat") : tx("Pay / answer", "Ödeme / cevap")}
                v={`${draft.ratePerTask} USDC`}
              />
              <Fact k={tx("Qualification test", "Yetkinlik testi")} v={draft.quiz ? tx(`${draft.quiz.questions.length} questions`, `${draft.quiz.questions.length} soru`) : tx("none", "yok")} />
              <Fact k={tx("Budget", "Bütçe")} v={`${draft.budget} USDC`} />
              <Fact k={tx("Open for", "Açık kalma")} v={`${draft.hours} ${tx("h", "sa")}`} />
            </div>
            <button className="btn" onClick={() => onDraft(draft)}>
              {tx("Review and fund this project", "Bu projeyi kontrol et ve fonla")} <Icon name="arrowRight" />
            </button>
            <p className="text-xs text-ink/55">{tx("You can still edit everything, including each task, before anything goes on chain.", "Zincire bir şey gitmeden önce her görev dahil her şeyi düzenleyebilirsin.")}</p>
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
          placeholder={draft ? tx("Ask for changes, e.g. \"make it 15 tasks\"", "Değişiklik iste, örneğin \"15 görev yap\"") : tx("Type your answer…", "Cevabını yaz…")}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
        />
        <button className="btn" disabled={busy || !input.trim()} type="submit">
          {tx("Send", "Gönder")}
        </button>
      </form>
      <p className="px-4 pb-3 text-[11px] text-ink/45">
        {tx(
          "Kalibra AI runs on a DeepSeek model through OpenRouter; your messages are sent there to draft the project. Do not paste secrets or personal data here.",
          "Kalibra AI, OpenRouter üzerinden bir DeepSeek modeliyle çalışır; mesajların projeyi hazırlamak için oraya gönderilir. Buraya sır ya da kişisel veri yapıştırma.",
        )}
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
