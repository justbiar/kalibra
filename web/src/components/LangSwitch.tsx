"use client";

import { useRouter } from "next/navigation";
import { LANG_COOKIE, type Lang } from "@/lib/dict";
import { useLang } from "@/lib/i18n";

function saveLang(l: Lang) {
  document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
}

/** TR / EN toggle: stores the choice in a cookie and re-renders the page in that language. */
export function LangSwitch({ className = "" }: { className?: string }) {
  const lang = useLang();
  const router = useRouter();
  const set = (l: Lang) => {
    saveLang(l);
    router.refresh();
  };
  return (
    <span className={`inline-flex shrink-0 rounded-full border border-ink/15 p-0.5 font-mono text-[11px] ${className}`} role="group" aria-label="Language">
      {(["tr", "en"] as const).map((l) => (
        <button
          key={l}
          onClick={() => set(l)}
          aria-pressed={lang === l}
          className={`rounded-full px-2 py-1 uppercase ${lang === l ? "bg-ink text-paper" : "text-ink/55 hover:text-ink"}`}
        >
          {l}
        </button>
      ))}
    </span>
  );
}
