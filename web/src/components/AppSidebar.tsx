"use client";

import Link from "next/link";
import type { Dict } from "@/lib/dict";
import { useT } from "@/lib/i18n";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";

/** Shorter labels for the phone header, where six links share one screen width. */
const SHORT: Record<string, keyof Dict> = { "/work": "shortWork", "/company/new": "shortPost", "/company": "shortProjects" };

const SECTIONS: { title: keyof Dict; links: [string, keyof Dict, IconName][] }[] = [
  {
    title: "experts",
    links: [
      ["/explore", "explore", "compass"],
      ["/work", "myWork", "briefcase"],
      ["/earnings", "earnings", "wallet"],
      ["/profile", "profile", "user"],
    ],
  },
  {
    title: "companies",
    links: [
      ["/company/new", "postProject", "plus"],
      ["/company", "myProjects", "layers"],
    ],
  },
];

function isActive(path: string | null, href: string) {
  if (!path) return false;
  if (href === "/company") return path === "/company";
  return path === href || path.startsWith(`${href}/`);
}

export function SidebarLinks({ mobile = false }: { mobile?: boolean }) {
  const path = usePathname();
  const t = useT();
  const L = (k: keyof Dict) => t[k] as string;
  if (mobile) {
    return SECTIONS.flatMap((s) => s.links).map(([href, label, icon]) => (
      <Link
        key={href}
        href={href}
        className={`flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-sm ${isActive(path, href) ? "bg-ink text-paper" : "text-ink/70"}`}
      >
        <Icon name={icon} className="h-3.5 w-3.5" />
        <span className="sm:hidden">{L(SHORT[href] ?? label)}</span>
        <span className="hidden sm:inline">{L(label)}</span>
      </Link>
    ));
  }
  return SECTIONS.map((s) => (
    <div key={s.title} className="space-y-1">
      <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-[0.16em] text-ink/40">{L(s.title)}</div>
      {s.links.map(([href, label, icon]) => {
        const active = isActive(path, href);
        return (
          <Link
            key={href}
            href={href}
            className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
              active ? "bg-ink text-paper" : "text-ink/70 hover:bg-ink/5 hover:text-ink"
            }`}
          >
            <Icon name={icon} />
            {L(label)}
          </Link>
        );
      })}
    </div>
  ));
}
