/** Kalibra mark: a calibration dial (arc with a needle) next to the wordmark. */
export function Logo({ className = "h-7", markOnly = false }: { className?: string; markOnly?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 text-flame ${className}`}>
      <svg viewBox="0 0 32 32" className="h-full w-auto" aria-hidden>
        <path d="M4 22a12 12 0 0 1 24 0" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
        <path d="M16 22 22.5 11.5" stroke="var(--color-ink)" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="16" cy="22" r="3.4" fill="var(--color-ink)" />
      </svg>
      {!markOnly && <span className="display text-[1.55em] leading-none tracking-tight">kalibra</span>}
    </span>
  );
}
