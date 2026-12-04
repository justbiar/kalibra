import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { HttpError } from "./chain";
import { buildTasks, type GeneratedTask } from "./tasks";

export const MODEL = "claude-opus-5-5";
export const MAX_TASKS = 20;
export const MAX_CHECKS = 5;

export type GenerateInput = {
  brief: string; // what the company wants to evaluate
  category: string;
  language: string;
  count: number; // regular tasks
  checks: number; // check (honeypot) tasks
};

const Schema = z.object({
  tasks: z.array(
    z.object({
      prompt: z.string(),
      first_response: z.string(),
      second_response: z.string(),
    }),
  ),
  checks: z.array(
    z.object({
      prompt: z.string(),
      correct_response: z.string(),
      wrong_response: z.string(),
    }),
  ),
});

const SYSTEM = `You write evaluation data for an RLHF labeling market. Experts compare two model responses to the same prompt and pick the better one.

Write two kinds of items:
- Regular tasks: a realistic user prompt in the requested domain and two plausible model responses. Make the two responses differ in quality in ways a domain expert can judge (correctness, completeness, safety, clarity). The better one must not always be the longer one, and neither may be obviously absurd.
- Check tasks: a prompt with one response that is clearly and verifiably correct and one that is clearly wrong to anyone paying attention. They look like normal tasks and are used to catch experts who click at random.

Never include real personal data, real secrets, API keys or credentials. Keep each response under 1200 characters. Write everything in the requested language.`;

/** Asks Claude for a task set; buildTasks shuffles sides and order. */
export async function generateTasks(input: GenerateInput): Promise<GeneratedTask[]> {
  if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, "AI task generation is not configured on this server");
  const client = new Anthropic();

  const response = await client.messages
    .parse({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: "low", format: zodOutputFormat(Schema) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `Domain: ${input.category}
Language: ${input.language}
What the company wants to evaluate:
<brief>
${input.brief}
</brief>

Write exactly ${input.count} regular tasks and exactly ${input.checks} check tasks.`,
      },
    ],
    })
    .catch((e: unknown) => {
      if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, "Claude is rate limited right now. Try again in a minute.");
      if (e instanceof Anthropic.APIError) throw new HttpError(502, `Claude API error (${e.status ?? "network"})`);
      throw e;
    });

  if (response.stop_reason === "refusal") throw new HttpError(422, "The model declined this brief. Rephrase it and try again.");
  if (response.stop_reason === "max_tokens") throw new HttpError(502, "The generated set was too long. Ask for fewer tasks.");
  const out = response.parsed_output;
  if (!out) throw new HttpError(502, "The model returned an unreadable task set. Try again.");

  return buildTasks(
    out.tasks.slice(0, input.count).map((t) => ({ prompt: t.prompt, first: t.first_response, second: t.second_response })),
    out.checks.slice(0, input.checks).map((t) => ({ prompt: t.prompt, correct: t.correct_response, wrong: t.wrong_response })),
  );
}
