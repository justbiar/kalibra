/** The operator wallet that posts Kalibra's own sample projects on every deployment (public address). */
const HOUSE = "0xd1b49dd4dcaeb665a43555938a0d4f82d08956f7";

/** Company badge on project cards: the Kalibra mark for projects the platform posts itself, the initial otherwise. */
export function CompanyAvatar({ name, company, className = "h-9 w-9 text-sm" }: { name?: string; company?: string; className?: string }) {
  if (company?.toLowerCase() === HOUSE)
    return (
      <span className={`relative grid shrink-0 place-items-center rounded-xl bg-ink text-paper ${className}`} title="Posted by Kalibra">
        <span className="font-serif text-[1.9em] italic leading-none">k</span>
        <span className="absolute bottom-[22%] right-[18%] h-[18%] w-[18%] rounded-full bg-flame" aria-hidden />
      </span>
    );
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl bg-ink font-semibold text-paper ${className}`}>{(name || "#").slice(0, 1).toUpperCase()}</span>
  );
}
