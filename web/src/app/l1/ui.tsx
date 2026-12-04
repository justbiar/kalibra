import Link from "next/link";
import type { ReactNode } from "react";
import { CHAIN, RPC_URL } from "@/lib/chain";

export function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-12">
      <Link href="/l1" className="font-mono text-xs uppercase tracking-[0.2em] text-ink/50">
        {CHAIN.name} explorer · chain {CHAIN.id}
      </Link>
      <h1 className="mt-2 mb-6 break-all text-3xl font-semibold">{title}</h1>
      <div className="overflow-hidden rounded-2xl bg-paper">{children}</div>
      <p className="mt-4 break-all text-xs text-ink/45">Read live from the chain&apos;s RPC: {RPC_URL}</p>
    </main>
  );
}

export function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-4 border-b border-ink/10 px-5 py-3 text-sm last:border-0">
      <span className="font-mono text-xs uppercase tracking-[0.12em] text-ink/45">{k}</span>
      <span className="min-w-0 break-all">{children}</span>
    </div>
  );
}

export function Addr({ a, name }: { a?: string | null; name?: string | null }) {
  if (!a) return <>-</>;
  return (
    <Link className="font-mono text-flame underline" href={`/l1/address/${a}`}>
      {a}
      {name ? <span className="ml-2 font-sans text-ink/60 no-underline">({name})</span> : null}
    </Link>
  );
}

export const when = (t: number) => new Date(t * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC";
