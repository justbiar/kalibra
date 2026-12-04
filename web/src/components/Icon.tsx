const PATHS: Record<string, string> = {
  compass: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm3.5-12.5-2 5-5 2 2-5 5-2Z",
  briefcase: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  wallet: "M4 7h14a2 2 0 0 1 2 2v9H4zM4 7l11-3v3M16 13h1",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  plus: "M12 5v14M5 12h14",
  layers: "m12 4 8 4-8 4-8-4 8-4Zm-8 8 8 4 8-4M4 16l8 4 8-4",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4",
  check: "m5 12 5 5 9-10",
  arrowLeft: "M19 12H5m6-6-6 6 6 6",
  arrowRight: "M5 12h14m-6-6 6 6-6 6",
  close: "M6 6l12 12M18 6 6 18",
  shield: "M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4l3 2",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  coins: "M9 11a5 3 0 1 0 0-.01M4 11v4c0 1.7 2.2 3 5 3s5-1.3 5-3v-4M15 7a5 3 0 0 1 5 3v4c0 1.4-1.6 2.6-4 2.9",
  bolt: "M13 3 5 14h6l-1 7 8-11h-6l1-7Z",
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-4 w-4" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
