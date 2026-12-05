/** Kalibra wordmark: italic serif "kalibra" with a flame dot. markOnly shows the "k" and the dot. */
export function Logo({ className = "h-7", markOnly = false }: { className?: string; markOnly?: boolean }) {
  return (
    <span className={`inline-flex items-end text-ink ${className}`}>
      <span className="font-serif text-[1.75em] italic leading-[0.8] tracking-[-0.01em]">{markOnly ? "k" : "kalibra"}</span>
      <span className="mb-[0.12em] ml-[0.08em] inline-block h-[0.42em] w-[0.42em] shrink-0 rounded-full bg-flame" aria-hidden />
    </span>
  );
}
