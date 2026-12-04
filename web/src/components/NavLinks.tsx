"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV_LINKS = [
  ["/explore", "Explore projects"],
  ["/company", "For companies"],
] as const;

const base = "hidden rounded-full px-3 py-1.5 text-sm transition sm:block";

export function NavLinks() {
  const path = usePathname();
  return NAV_LINKS.map(([href, label]) => (
    <Link
      key={href}
      href={href}
      className={`${base} ${path.startsWith(href) ? "bg-ink text-paper" : "text-ink/70 hover:text-ink"}`}
    >
      {label}
    </Link>
  ));
}

/** Same links without the active state, shown while the pathname streams in. */
export function NavLinksStatic() {
  return NAV_LINKS.map(([href, label]) => (
    <Link key={href} href={href} className={`${base} text-ink/70 hover:text-ink`}>
      {label}
    </Link>
  ));
}
