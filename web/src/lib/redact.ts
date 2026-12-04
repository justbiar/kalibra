// Client-side redaction: runs in the company's browser before task data leaves the machine.
// Regex rules for known secret / PII formats, plus a Shannon-entropy pass for unknown high-entropy tokens.

export type RedactionHit = { kind: string; match: string };

const RULES: { kind: string; re: RegExp }[] = [
  { kind: "Private key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { kind: "OpenAI / Anthropic key", re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}\b/g },
  { kind: "GitHub token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b/g },
  { kind: "AWS access key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { kind: "Slack token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
  { kind: "Stripe key", re: /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g },
  { kind: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { kind: "JWT", re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { kind: "EVM private key", re: /\b0x[a-fA-F0-9]{64}\b/g },
  { kind: "Email", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { kind: "IBAN", re: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g },
  { kind: "Phone", re: /(?<![\w])\+?\d{1,3}[ .-]?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{2,4}(?:[ .-]?\d{2})?(?![\w])/g },
];

export function shannonEntropy(s: string): number {
  const freq = new Map<string, number>();
  for (const c of s) freq.set(c, (freq.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

const ENTROPY_MIN_LEN = 24;
const ENTROPY_THRESHOLD = 4.0;

export const REDACTED = "[REDACTED]";

export function redact(input: string): { text: string; hits: RedactionHit[] } {
  const hits: RedactionHit[] = [];
  let text = input;

  for (const { kind, re } of RULES) {
    text = text.replace(re, (m) => {
      hits.push({ kind, match: m });
      return REDACTED;
    });
  }

  // Unknown secrets: long tokens made of key-like characters with high entropy.
  text = text.replace(/[A-Za-z0-9+/=_-]{24,}/g, (m) => {
    if (m.length >= ENTROPY_MIN_LEN && shannonEntropy(m) >= ENTROPY_THRESHOLD && /\d/.test(m) && /[A-Za-z]/.test(m)) {
      hits.push({ kind: "High-entropy string", match: m });
      return REDACTED;
    }
    return m;
  });

  return { text, hits };
}
