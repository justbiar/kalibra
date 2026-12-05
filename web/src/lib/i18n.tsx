"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DICT, type Dict, type Lang } from "./dict";

const LangContext = createContext<Lang>("en");

export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export function useLang(): Lang {
  return useContext(LangContext);
}

export function useT(): Dict {
  return DICT[useContext(LangContext)];
}

/** Strings that library code (market.ts, access.ts) returns in English, with their Turkish copy. */
const LIB: Record<string, string> = {
  Open: "Açık",
  Closed: "Kapandı",
  "Final review": "Son kontrol",
  Ended: "Bitti",
  ended: "bitti",
  "Open to everyone": "Herkese açık",
  "GitHub required": "GitHub gerekli",
  "ORCID required": "ORCID gerekli",
  "Verified GitHub account": "Doğrulanmış GitHub hesabı",
  "Verified ORCID iD": "Doğrulanmış ORCID iD",
  "Anyone with a wallet and a profile can join.": "Cüzdanı ve profili olan herkes katılabilir.",
  "Experts must link a GitHub account through OAuth first.": "Uzman önce OAuth ile bir GitHub hesabı bağlamalı.",
  "Experts must link an ORCID iD first (for researchers).": "Uzman önce bir ORCID iD bağlamalı (araştırmacılar için).",
  // Reasons the server stores for unpaid answers (src/server/settle.ts).
  "wrong answer on a check task": "kontrol görevine yanlış cevap",
  "check accuracy below 80%": "kontrol isabeti %80'in altında",
  "answered too fast": "çok hızlı cevaplandı",
  "failed a honeypot task this epoch": "bu dönem bir kontrol görevi yanlış",
};

export function trText(s: string, lang: Lang): string {
  if (lang !== "tr" || !s) return s;
  if (LIB[s]) return LIB[s];
  const m = s.match(/^(\d+)([mhd]) left$/);
  if (m) return `${m[1]} ${{ m: "dk", h: "sa", d: "gün" }[m[2] as "m" | "h" | "d"]} kaldı`;
  return s;
}

/**
 * Inline copy for app pages: tx("English", "Türkçe") picks the visitor's language.
 * tx("Open") with one argument translates a string that library code returned.
 */
export function useTx() {
  const lang = useContext(LangContext);
  return (en: string, tr?: string) => (tr === undefined ? trText(en, lang) : lang === "tr" ? tr : en);
}
