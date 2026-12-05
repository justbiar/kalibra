"use client";

import { useTx } from "@/lib/i18n";
import { QUIZ_MAX, QUIZ_MIN, QUIZ_PASS_PCT, type QuizDraft } from "@/lib/quiz";
import { Icon } from "@/components/Icon";

const EMPTY = { prompt: "", options: ["", "", "", ""] };

/** Optional qualification test: multiple choice, unpaid, taken before staking. */
export function QuizEditor({ quiz, onChange }: { quiz: QuizDraft | null; onChange: (q: QuizDraft | null) => void }) {
  const tx = useTx();
  const q = quiz ?? { questions: [], answers: [] };
  const set = (questions: QuizDraft["questions"], answers: number[]) => onChange(questions.length ? { questions, answers } : null);
  const edit = (i: number, patch: Partial<QuizDraft["questions"][number]>) =>
    set(
      q.questions.map((x, j) => (j === i ? { ...x, ...patch } : x)),
      q.answers,
    );

  return (
    <div className="space-y-3 border-t border-ink/10 pt-6">
      <div>
        <h2 className="font-semibold">{tx("Qualification test (optional)", "Yetkinlik testi (isteğe bağlı)")}</h2>
        <p className="text-sm text-ink/55">
          {tx(
            `${QUIZ_MIN} to ${QUIZ_MAX} multiple-choice questions experts answer before staking. Unpaid; ${QUIZ_PASS_PCT}% to pass; the correct answers stay on the server.`,
            `Uzmanların stake etmeden önce çözdüğü ${QUIZ_MIN}-${QUIZ_MAX} çoktan seçmeli soru. Ödemesiz; geçmek için %${QUIZ_PASS_PCT}; doğru cevaplar sunucuda kalır.`,
          )}
        </p>
      </div>
      {q.questions.map((x, i) => (
        <div key={i} className="space-y-2 rounded-xl border border-ink/10 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-ink/55">
            <span className="font-medium text-ink">
              {tx("Question", "Soru")} {i + 1}
            </span>
            <button
              className="text-ink/40 hover:text-flame"
              aria-label={tx("Remove question", "Soruyu sil")}
              onClick={() => set(q.questions.filter((_, j) => j !== i), q.answers.filter((_, j) => j !== i))}
            >
              <Icon name="close" className="h-3.5 w-3.5" />
            </button>
          </div>
          <input className="field text-sm" placeholder={tx("Question", "Soru")} value={x.prompt} onChange={(e) => edit(i, { prompt: e.target.value })} />
          <div className="grid gap-2 sm:grid-cols-2">
            {[0, 1, 2, 3].map((j) => (
              <label key={j} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`quiz-${i}`}
                  checked={q.answers[i] === j}
                  onChange={() => set(q.questions, q.answers.map((a, k) => (k === i ? j : a)))}
                  aria-label={tx("Correct option", "Doğru seçenek")}
                />
                <input
                  className="field text-sm"
                  placeholder={j < 2 ? tx(`Option ${j + 1}`, `Seçenek ${j + 1}`) : tx(`Option ${j + 1} (optional)`, `Seçenek ${j + 1} (isteğe bağlı)`)}
                  value={x.options[j] ?? ""}
                  onChange={(e) => edit(i, { options: [0, 1, 2, 3].map((k) => (k === j ? e.target.value : (x.options[k] ?? ""))) })}
                />
              </label>
            ))}
          </div>
        </div>
      ))}
      {q.questions.length < QUIZ_MAX && (
        <button className="btn-ghost" onClick={() => set([...q.questions, { ...EMPTY, options: [...EMPTY.options] }], [...q.answers, 0])}>
          <Icon name="plus" /> {tx("Add question", "Soru ekle")}
        </button>
      )}
    </div>
  );
}

/** Empty means no test; otherwise every question needs a prompt, 2+ options and a correct option that is filled in. */
export function quizValid(q: QuizDraft | null): boolean {
  if (!q || q.questions.length === 0) return true;
  if (q.questions.length < QUIZ_MIN || q.questions.length > QUIZ_MAX) return false;
  return q.questions.every((x, i) => x.prompt.trim() && x.options.filter((o) => o.trim()).length >= 2 && (x.options[q.answers[i]] ?? "").trim());
}
