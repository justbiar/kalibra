import Link from "next/link";
import { Suspense } from "react";
import { NavDemoLink } from "@/components/DemoBar";
import { LangSwitch } from "@/components/LangSwitch";
import { Logo } from "@/components/Logo";
import { ConnectButton } from "@/components/ConnectButton";
import { SidebarLinks } from "@/components/AppSidebar";
import { FujiNote } from "@/components/FujiNote";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-ink/10 bg-paper px-3 py-5 lg:flex">
        <Link href="/" aria-label="Kalibra home" className="mb-8 px-3">
          <Logo className="h-6" />
        </Link>
        <nav className="flex-1 space-y-6">
          <Suspense>
            <SidebarLinks />
          </Suspense>
        </nav>
        <div className="space-y-3 px-1">
          <div className="rounded-xl bg-canvas px-3 py-2 text-[11px] leading-snug text-ink/55">
            <FujiNote />
          </div>
          <div className="flex items-center justify-between gap-2 px-1">
            <LangSwitch />
            <NavDemoLink className="text-xs text-ink/60 underline underline-offset-2 hover:text-ink" />
          </div>
          <ConnectButton />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-ink/10 bg-paper/95 backdrop-blur lg:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Link href="/" aria-label="Kalibra home">
              <Logo className="h-5" />
            </Link>
            <span className="flex items-center gap-2">
              <LangSwitch />
              <ConnectButton />
            </span>
          </div>
          {/* Three by two on phones so every link is visible without sideways scrolling. */}
          <nav className="grid grid-cols-3 gap-1 px-3 pb-2 sm:flex sm:overflow-x-auto">
            <Suspense>
              <SidebarLinks mobile />
            </Suspense>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
