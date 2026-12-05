/**
 * Qualification test: a short multiple-choice exam an expert takes before staking. It is not paid and
 * costs nothing to fail. The correct answers stay on the server; experts only ever see the questions.
 */
export type QuizQuestion = { id: string; prompt: string; options: string[] };
export type Quiz = { questions: QuizQuestion[]; answers: Record<string, number>; passPct: number };
export type QuizResult = { passed: boolean; score: number; total: number; attempts: number; lastAt: number };

export const QUIZ_MIN = 3;
export const QUIZ_MAX = 10;
export const QUIZ_PASS_PCT = 80;
export const QUIZ_RETRY_MS = 24 * 60 * 60 * 1000;

/** How the company pays: per accepted answer, or per hour of verified active time on its tasks. */
export type PayMode = "task" | "hour";
export const isPayMode = (v: unknown): v is PayMode => v === "task" || v === "hour";
/** In hourly projects one answer counts at most this much active time, so idling on a task does not pay. */
export const HOURLY_CAP_MS_PER_TASK = 10 * 60 * 1000;

/** A quiz while the company edits it: answers[i] is the index of the correct option of questions[i]. */
export type QuizDraft = { questions: { prompt: string; options: string[] }[]; answers: number[] };

/** The upload form of a draft quiz, or undefined when the company left it empty. */
export function quizPayload(q: QuizDraft | null | undefined) {
  if (!q || q.questions.length === 0) return undefined;
  // Empty option slots are dropped, so the correct answer is re-indexed among the options that remain.
  const kept = q.questions.map((x) => x.options.flatMap((o, j) => (o.trim() ? [j] : [])));
  return {
    questions: q.questions.map((x, i) => ({ id: `q${i + 1}`, prompt: x.prompt.trim(), options: kept[i].map((j) => x.options[j].trim()) })),
    answers: Object.fromEntries(q.answers.map((a, i) => [`q${i + 1}`, kept[i].indexOf(a)])),
  };
}

/** Checks and normalizes a quiz from a company. Returns an error message, or the clean quiz. */
export function cleanQuiz(q: unknown): Quiz | string {
  const raw = q as { questions?: unknown; answers?: unknown };
  if (!raw || !Array.isArray(raw.questions)) return "Bad qualification test";
  if (raw.questions.length < QUIZ_MIN || raw.questions.length > QUIZ_MAX) return `A qualification test needs ${QUIZ_MIN} to ${QUIZ_MAX} questions`;
  const answers = (raw.answers ?? {}) as Record<string, unknown>;
  const questions: QuizQuestion[] = [];
  const clean: Record<string, number> = {};
  for (const [i, item] of (raw.questions as Record<string, unknown>[]).entries()) {
    const id = `q${i + 1}`;
    const prompt = typeof item?.prompt === "string" ? item.prompt.trim().slice(0, 1000) : "";
    const options = Array.isArray(item?.options)
      ? (item.options as unknown[]).map((o) => (typeof o === "string" ? o.trim().slice(0, 300) : "")).filter(Boolean)
      : [];
    const key = typeof item?.id === "string" ? item.id : id;
    const ans = Number(answers[key]);
    if (!prompt || options.length < 2 || options.length > 4) return `Question ${i + 1}: needs a prompt and 2 to 4 options`;
    if (!Number.isInteger(ans) || ans < 0 || ans >= options.length) return `Question ${i + 1}: pick the correct option`;
    questions.push({ id, prompt, options });
    clean[id] = ans;
  }
  return { questions, answers: clean, passPct: QUIZ_PASS_PCT };
}
