import Link from "next/link";
import { Suspense } from "react";
import { NavDemoLink } from "./DemoBar";
import { LangSwitch } from "./LangSwitch";
import { ConnectButton } from "./ConnectButton";
import { Logo } from "./Logo";
import { NavLinks, NavLinksStatic } from "./NavLinks";

export function Nav() {
  return (
    <header className="fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <nav className="flex items-center gap-1 rounded-full bg-paper/90 py-1.5 pl-4 pr-1.5 shadow-[0_8px_30px_-12px_rgba(0,0,0,0.25)] backdrop-blur">
        <Link href="/" aria-label="Kalibra home" className="mr-2">
          <Logo className="h-6" />
        </Link>
        <span className="mx-2 hidden h-5 w-px bg-ink/15 sm:block" />
        <Suspense fallback={<NavLinksStatic />}>
          <NavLinks />
        </Suspense>
        <span className="ml-2 flex items-center gap-1.5">
          <LangSwitch className="hidden sm:inline-flex" />
          <NavDemoLink className="btn-ghost hidden sm:inline-flex" />
          <ConnectButton />
        </span>
      </nav>
    </header>
  );
}
