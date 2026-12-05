import { NETWORK_LABEL } from "@/lib/chain";
import { Nav } from "@/components/Nav";
import { getDict } from "@/lib/lang";
import { Logo } from "@/components/Logo";

export default async function MarketingLayout({ children }: LayoutProps<"/">) {
  const d = await getDict();
  return (
    <>
      <Nav />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pb-20 pt-28 sm:px-8">{children}</main>
      <footer className="mx-auto mb-6 flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-5 text-xs text-ink/50 sm:px-8">
        <Logo className="h-5" />
        <span>
          {NETWORK_LABEL} · {d.testFunds} · {process.env.NEXT_PUBLIC_DEMO_MODE === "1" ? d.demoToken : d.circleToken}
        </span>
      </footer>
    </>
  );
}
