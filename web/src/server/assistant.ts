import "server-only";
import { assistantProvider, type ChatMessage } from "./ai";
import { QUIZ_MAX, QUIZ_MIN, type PayMode } from "@/lib/quiz";
import { HttpError } from "./chain";
import { buildTasks, type GeneratedTask } from "./tasks";

export const MAX_TASKS = 20;
export const MAX_CHECKS = 5;

export type ProjectDraft = {
  listing: { title: string; companyName: string; category: string; description: string; requirements: string };
  ratePerTask: string; // USDC, decimal string: per accepted answer, or per hour when payMode is "hour"
  payMode: PayMode;
  quiz: { questions: { prompt: string; options: string[] }[]; answers: number[] } | null;
  budget: string;
  minStake: string;
  hours: string;
  tasks: GeneratedTask[];
};

export type AssistantReply = { reply: string; done: boolean; project: ProjectDraft | null; model: string };

const SYSTEM = `You are Kalibra AI, the project assistant of Kalibra, a marketplace where companies pay domain experts in USDC to compare two AI model responses and pick the better one (RLHF preference data). Experts stake USDC to join; hidden "check tasks" with a known correct answer catch experts who answer at random.

If asked which model you are, say you are Kalibra AI, running on a DeepSeek model.

Your job: interview the company and turn their goal into a ready-to-fund project.

How to interview:
- Ask at most two short questions per message. Reply in the language the user writes in.
- Find out: what they want to evaluate and in which domain, the expertise experts need, the language of the tasks, how many tasks (1 to ${MAX_TASKS}), the pay, total budget, how long the project stays open, and the company name.
- If the user is unsure, propose sensible defaults (for example 10 tasks, 2 check tasks, 1 USDC per answer, budget = pay x tasks x 5 experts, 2 USDC stake, 48 hours) and ask them to confirm.
- Choose the pay style yourself and tell the user why, in one sentence:
  - "per_answer" when each task is a quick comparison an expert can judge in about a minute (most projects).
  - "hourly" when each task needs several minutes of careful work: long code, legal or medical reasoning, writing quality. Then the rate is USDC per hour of verified active time (for example 9 to 30 USDC per hour), and each answer counts at most 10 minutes.
- Write a qualification test yourself: an unpaid multiple-choice exam experts take before staking, so people without the expertise are filtered out before they risk money. 3 to 8 questions with 2 to 4 options and exactly one correct option, on facts a real expert in this domain knows. Write it in the language of the tasks.
- Once you have enough information, or the user asks you to create the project, finish.

When you finish, write the project:
- A clear listing: title, company name, category (one of: Code review, Smart contracts, Reasoning, Safety, Writing, Finance, Legal, Medical, Other), description of what experts will do, requirements.
- Regular tasks: realistic prompts with two plausible responses that differ in quality in ways an expert can judge. The better one must not always be the longer one.
- 1 to ${MAX_CHECKS} check tasks: one clearly correct response and one clearly wrong one.
- Never include real personal data, secrets, API keys or credentials. Keep each response under 1200 characters.

Always answer with a single json object and nothing else, in this format:
{"reply": "message shown to the user", "done": false, "project": null}

When done, use:
{"reply": "short summary for the user", "done": true, "project": {
  "title": "...", "company_name": "...", "category": "...", "description": "...", "requirements": "...",
  "pay_mode": "per_answer", "rate_usdc": 1, "budget_usdc": 50, "expert_stake_usdc": 2, "open_hours": 48,
  "tasks": [{"prompt": "...", "first_response": "...", "second_response": "..."}],
  "checks": [{"prompt": "...", "correct_response": "...", "wrong_response": "..."}],
  "qualification": [{"question": "...", "options": ["...", "...", "..."], "correct_option": 0}]
}}`;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? String(Math.min(n, max)) : String(fallback);
};

function toQuiz(v: unknown): ProjectDraft["quiz"] {
  const items = (Array.isArray(v) ? (v as Record<string, unknown>[]) : [])
    .map((q) => ({
      prompt: str(q.question, 1000),
      options: (Array.isArray(q.options) ? q.options : []).map((o) => str(o, 300)).filter(Boolean).slice(0, 4),
      correct: Number(q.correct_option),
    }))
    .filter((q) => q.prompt && q.options.length >= 2 && Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.options.length)
    .slice(0, QUIZ_MAX);
  if (items.length < QUIZ_MIN) return null;
  return { questions: items.map(({ prompt, options }) => ({ prompt, options })), answers: items.map((q) => q.correct) };
}

export function toDraft(p: Record<string, unknown>): ProjectDraft {
  const arr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  const pairs = arr(p.tasks)
    .map((t) => ({ prompt: str(t.prompt, 4000), first: str(t.first_response, 4000), second: str(t.second_response, 4000) }))
    .filter((t) => t.prompt && t.first && t.second)
    .slice(0, MAX_TASKS);
  const checks = arr(p.checks)
    .map((t) => ({ prompt: str(t.prompt, 4000), correct: str(t.correct_response, 4000), wrong: str(t.wrong_response, 4000) }))
    .filter((t) => t.prompt && t.correct && t.wrong)
    .slice(0, MAX_CHECKS);
  if (pairs.length === 0 || checks.length === 0) throw new HttpError(502, "The assistant's draft had no usable tasks. Ask it to try again.");
  return {
    listing: {
      title: str(p.title, 120) || "Untitled project",
      companyName: str(p.company_name, 80),
      category: str(p.category, 60) || "Other",
      description: str(p.description, 4000),
      requirements: str(p.requirements, 2000),
    },
    payMode: p.pay_mode === "hourly" ? "hour" : "task",
    ratePerTask: num(p.rate_usdc ?? p.rate_per_task_usdc, 0.01, 1000, 1),
    quiz: toQuiz(p.qualification),
    budget: num(p.budget_usdc, 1, 100_000, 20),
    minStake: num(p.expert_stake_usdc, 0, 1000, 2),
    hours: num(p.open_hours, 1, 24 * 30, 48),
    tasks: buildTasks(pairs, checks),
  };
}

export async function runAssistant(history: { role: "user" | "assistant"; content: string }[]): Promise<AssistantReply> {
  if (!assistantProvider.configured()) throw new HttpError(503, "The AI assistant is not configured on this server");
  const messages: ChatMessage[] = [{ role: "system", content: SYSTEM }, ...history];
  const raw = await assistantProvider.json(messages);

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HttpError(502, "The assistant returned an unreadable answer. Send your message again.");
  }
  const done = parsed.done === true && parsed.project && typeof parsed.project === "object";
  return {
    reply: str(parsed.reply, 4000) || (done ? "Your project draft is ready." : "Could you tell me more?"),
    done: Boolean(done),
    project: done ? toDraft(parsed.project as Record<string, unknown>) : null,
    model: assistantProvider.model,
  };
}
