"use client";

import { useState } from "react";
import { useNow } from "@/lib/useNow";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getJson, useSignedPost } from "@/lib/api";
import { useTx } from "@/lib/i18n";
import type { QuizQuestion, QuizResult } from "@/lib/quiz";

type QuizRes = { quiz: { questions: QuizQuestion[]; passPct: number } | null; result: QuizResult | null; retryAt: number | null };

export function useQuiz(poolId: string, address: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["quiz", poolId, address?.toLowerCase()],
    queryFn: () => getJson<QuizRes>(`/api/pools/${poolId}/quiz${address ? `?address=${address}` : ""}`),
    enabled,
  });
}

/** The unpaid qualification test an expert takes before staking. Graded on the server. */
export function QuizSection({ poolId, address }: { poolId: string; address: string }) {
  const tx = useTx();
  const qc = useQueryClient();
  const signedPost = useSignedPost();
  const q = useQuiz(poolId, address, true);
  const now = useNow();
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const quiz = q.data?.quiz;
  const result = q.data?.result;
  if (!quiz) return null;
  // A failed try locks the test for 24 hours; the server enforces it too.
  const waiting = Boolean(q.data?.retryAt && Number(now) * 1000 < q.data.retryAt);
  const all = quiz.questions.every((x) => picked[x.id] !== undefined);

  async function submit() {
    setBusy(true);
    setMsg("");
    try {
      await signedPost(`/api/pools/${poolId}/quiz`, "take-quiz", poolId, { mode: "take", answers: picked });
      await qc.invalidateQueries({ queryKey: ["quiz", poolId] });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="quiz" className="space-y-4 rounded-2xl border border-violet/30 bg-paper p-5">
      <div>
        <h3 className="font-semibold">{tx("Qualification test", "Yetkinlik testi")}</h3>
        <p className="text-sm text-ink/60">
          {tx(
            `${quiz.questions.length} questions, ${quiz.passPct}% to pass. Free: it is not paid and failing costs nothing. Pass it before you stake.`,
            `${quiz.questions.length} soru, geçmek için %${quiz.passPct}. Ücretsiz: ödeme yok, kalmanın bir bedeli yok. Stake etmeden önce geçmelisin.`,
          )}
        </p>
      </div>
      {result && (
        <p className={`rounded-xl px-3 py-2 text-sm ${result.passed ? "bg-mint/12 text-mint" : "bg-flame/10 text-flame"}`}>
          {result.passed
            ? tx(`Passed: ${result.score} of ${result.total}.`, `Geçtin: ${result.total} sorudan ${result.score}.`)
            : tx(
                `Not passed: ${result.score} of ${result.total}. You can try again 24 hours after your last try.`,
                `Geçemedin: ${result.total} sorudan ${result.score}. Son denemenden 24 saat sonra tekrar deneyebilirsin.`,
              )}
        </p>
      )}
      {!result?.passed && !waiting && (
        <>
          <ol className="space-y-4">
            {quiz.questions.map((x, i) => (
              <li key={x.id} className="space-y-2">
                <div className="text-sm font-medium">
                  {i + 1}. {x.prompt}
                </div>
                <div className="space-y-1.5">
                  {x.options.map((o, j) => (
                    <label
                      key={j}
                      className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                        picked[x.id] === j ? "border-violet bg-violet/5" : "border-ink/10 hover:bg-ink/3"
                      }`}
                    >
                      <input type="radio" className="mt-0.5" name={x.id} checked={picked[x.id] === j} onChange={() => setPicked((p) => ({ ...p, [x.id]: j }))} />
                      {o}
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          <button className="btn w-full" disabled={busy || !all} onClick={submit}>
            {busy ? tx("Grading…", "Puanlanıyor…") : tx("Sign and submit the test", "İmzala ve testi gönder")}
          </button>
        </>
      )}
      {msg && <p className="text-sm text-flame">{msg}</p>}
    </section>
  );
}
