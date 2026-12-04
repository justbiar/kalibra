import type { ReactNode } from "react";

export function PageHeader({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="text-sm text-ink/60">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

const TONES = {
  open: "bg-mint/12 text-mint",
  warn: "bg-amber-500/15 text-amber-700",
  muted: "bg-ink/6 text-ink/55",
  flame: "bg-flame/12 text-flame",
  violet: "bg-violet/12 text-violet",
} as const;

export function Badge({ children, tone = "muted" }: { children: ReactNode; tone?: keyof typeof TONES }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

export function StatCard({ label, value, hint, accent = false }: { label: string; value: ReactNode; hint?: ReactNode; accent?: boolean }) {
  return (
    <div className={`rounded-2xl border p-5 ${accent ? "border-flame/30 bg-flame/5" : "border-ink/10 bg-paper"}`}>
      <div className="text-xs text-ink/55">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tracking-tight ${accent ? "text-flame" : ""}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-ink/50">{hint}</div>}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="halftone-soft flex flex-col items-center gap-3 rounded-2xl border border-dashed border-ink/15 px-6 py-16 text-center">
      <div className="text-lg font-semibold">{title}</div>
      {children && <div className="max-w-md text-sm text-ink/60">{children}</div>}
      {action}
    </div>
  );
}

export function Progress({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink/10">
      <div className="h-full rounded-full bg-flame transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}
