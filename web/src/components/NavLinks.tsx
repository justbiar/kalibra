"use client";

import Link from "next/link";
import { useT } from "@/lib/i18n";
import { usePathname } from "next/navigation";

export const NAV_LINKS = [
  ["/explore", "navExplore"],
  ["/company", "navCompanies"],
  ["/deck", "navDeck"],
] as const;

const base = "hidden rounded-full px-3 py-1.5 text-sm transition sm:block";

export function NavLinks() {
  const path = usePathname();
  const t = useT();
  return NAV_LINKS.map(([href, key]) => (
    <Link
      key={href}
      href={href}
      className={`${base} ${path.startsWith(href) ? "bg-ink text-paper" : "text-ink/70 hover:text-ink"}`}
    >
      {t[key]}
    </Link>
  ));
}

/** Same links without the active state, shown while the pathname streams in. */
export function NavLinksStatic() {
  const t = useT();
  return NAV_LINKS.map(([href, key]) => (
    <Link key={href} href={href} className={`${base} text-ink/70 hover:text-ink`}>
      {t[key]}
    </Link>
  ));
}
