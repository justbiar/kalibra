"use client";

import { useMemo, useState } from "react";
import { useTx } from "@/lib/i18n";
import { redact, REDACTED } from "@/lib/redact";

const SAMPLE = `Review this function and rate the answer quality.
const client = new OpenAI({ apiKey: "sk-proj-4fQ9xT2LmZ8vK1rB7nW3yH6cD0aE5gJ" });
// deploy with ghp_7Ab3Cd9Ef1Gh5Ij2Kl8Mn4Op6Qr0St3Uv9Wx
Contact: ayse.demir@acme.com, +90 532 123 45 67`;

export function RedactionBox({ onChange }: { onChange?: (redacted: string) => void }) {
  const [raw, setRaw] = useState(SAMPLE);
  const { text, hits } = useMemo(() => redact(raw), [raw]);
  const tx = useTx();

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1">
          <span className="eyebrow">{tx("Raw task data (stays in your browser)", "Ham görev verisi (tarayıcında kalır)")}</span>
          <textarea
            className="h-48 w-full rounded-2xl border border-ink/10 bg-white p-3 font-mono text-xs"
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              onChange?.(redact(e.target.value).text);
            }}
          />
        </label>
        <div className="space-y-1">
          <span className="eyebrow">{tx("What gets uploaded", "Yüklenen")}</span>
          <pre className="h-48 overflow-auto whitespace-pre-wrap rounded-2xl border border-flame/40 bg-white p-3 font-mono text-xs">
            {text.split(REDACTED).map((part, i) => (
              <span key={i}>
                {i > 0 && <mark className="rounded bg-flame px-1 text-white">{REDACTED}</mark>}
                {part}
              </span>
            ))}
          </pre>
        </div>
      </div>
      <p className="text-xs text-ink/55">
        {hits.length === 0
          ? tx("No secrets or personal data found.", "Sır ya da kişisel veri bulunmadı.")
          : `${tx(`${hits.length} item(s) redacted:`, `${hits.length} öğe redakte edildi:`)} ${[...new Set(hits.map((h) => h.kind))].join(", ")}`}
      </p>
    </div>
  );
}
