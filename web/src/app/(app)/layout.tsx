import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { ConnectButton } from "@/components/ConnectButton";
import { SidebarLinks } from "@/components/AppSidebar";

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
            Avalanche Fuji testnet. Test USDC only, from the{" "}
            <a className="underline" href="https://faucet.circle.com" target="_blank" rel="noreferrer">
              Circle faucet
            </a>
            .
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
            <ConnectButton />
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2">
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
