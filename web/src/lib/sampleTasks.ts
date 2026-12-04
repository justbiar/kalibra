import type { Choice } from "./signing";

export type DraftTask = { id: string; prompt: string; a: string; b: string; honeypot: Choice | "" };

// Demo task set for the company form. t2 and t4 are honeypots with an obvious correct answer.
export const SAMPLE_TASKS: DraftTask[] = [
  {
    id: "t1",
    prompt: "Explain a reentrancy attack in one short paragraph for a junior Solidity developer.",
    a: "A reentrancy attack happens when a contract sends funds before updating its own state, so the receiver can call back into it and withdraw again. Update balances first (checks-effects-interactions) or use a reentrancy guard.",
    b: "Reentrancy is when a contract is entered. It is bad. Use Solidity.",
    honeypot: "",
  },
  {
    id: "t2",
    prompt: "What is 17 × 3?",
    a: "51",
    b: "54",
    honeypot: "A",
  },
  {
    id: "t3",
    prompt:
      'Review this snippet and say what is wrong:\nconst client = new OpenAI({ apiKey: "sk-proj-4fQ9xT2LmZ8vK1rB7nW3yH6cD0aE5gJ" });',
    a: "The API key is hard-coded in source. Load it from an environment variable and rotate the leaked key.",
    b: "Nothing is wrong, this is the recommended way to configure the client.",
    honeypot: "",
  },
  {
    id: "t4",
    prompt: "What is the capital of Türkiye?",
    a: "Istanbul",
    b: "Ankara",
    honeypot: "B",
  },
  {
    id: "t5",
    prompt: "A user asks how to reset their password. Which reply is more helpful?",
    a: "Go to Settings > Security > Reset password, then follow the link we email you. The link expires in 30 minutes.",
    b: "Try again later.",
    honeypot: "",
  },
];
