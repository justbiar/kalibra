import type { Choice } from "@/lib/signing";

export type GeneratedTask = { id: string; prompt: string; a: string; b: string; honeypot: Choice | "" };
export type RawPair = { prompt: string; first: string; second: string };
export type RawCheck = { prompt: string; correct: string; wrong: string };

const rand = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n;

/**
 * Turns model output into tasks: each pair lands on a random side, check tasks get their known answer,
 * and the whole set is shuffled so a check task's position gives nothing away.
 */
export function buildTasks(pairs: RawPair[], checks: RawCheck[]): GeneratedTask[] {
  const items: Omit<GeneratedTask, "id">[] = [
    ...pairs.map((t) => {
      const swap = rand(2) === 1;
      return { prompt: t.prompt, a: swap ? t.second : t.first, b: swap ? t.first : t.second, honeypot: "" as const };
    }),
    ...checks.map((t) => {
      const swap = rand(2) === 1;
      return { prompt: t.prompt, a: swap ? t.wrong : t.correct, b: swap ? t.correct : t.wrong, honeypot: (swap ? "B" : "A") as Choice };
    }),
  ];
  for (let i = items.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items.map((t, i) => ({ id: `t${i + 1}`, ...t }));
}
