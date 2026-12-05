import Link from "next/link";
import { DemoCta } from "@/components/DemoBar";
import { LiveStats } from "@/components/LiveStats";
import { getDict } from "@/lib/lang";

export default async function Home() {
  const d = await getDict();
  return (
    <div className="space-y-24">
      {/* Hero */}
      <section className="grid items-end gap-8 pt-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-7">
          <p className="eyebrow">{d.eyebrow}</p>
          <h1 className="display text-[clamp(3.6rem,10vw,8.5rem)] uppercase">
            {d.heroA}
            <br />
            <span className="text-flame">{d.heroB}</span>
          </h1>
          <p className="max-w-xl text-lg text-ink/70">{d.heroBody}</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/company/new" className="btn px-7 py-3.5 text-base">
              {d.postProject}
            </Link>
            <Link href="/explore" className="btn-ghost px-7 py-3.5 text-base">
              {d.findWork}
            </Link>
            <DemoCta className="btn-dark px-7 py-3.5 text-base" />
          </div>
        </div>
        <div className="halftone relative aspect-[5/4] overflow-hidden rounded-[2rem]">
          <div className="absolute bottom-5 left-5 right-5 rounded-2xl bg-paper/95 p-4 font-mono text-xs leading-relaxed shadow-lg">
            <div className="mb-1 inline-block rounded-full bg-lemon px-2 py-0.5 text-[10px] uppercase tracking-wider">{d.example}</div>
            <div className="text-ink/50">claim(poolId, cumulative, proof)</div>
            <div>
              <span className="text-mint">✓</span> 12.00 USDC → 0x7099…79C8
            </div>
            <div className="text-ink/50">{d.rootFinal}</div>
          </div>
        </div>
      </section>

      {/* Live numbers */}
      <section>
        <LiveStats />
      </section>

      {/* Problem */}
      <section className="space-y-10">
        <h2 className="display text-[clamp(2.8rem,7vw,6rem)] uppercase">
          {d.problemA}
          <br />
          <span className="text-violet">{d.problemB}</span>
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          {d.problems.map(([title, body]) => (
            <div key={title} className="card halftone-soft space-y-3">
              <h3 className="text-xl font-semibold">{title}</h3>
              <p className="text-ink/65">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="grid gap-3 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="flex flex-col justify-between rounded-[var(--radius-card)] bg-ink p-8 text-paper">
          <h2 className="display text-[clamp(2.6rem,5vw,4.5rem)] uppercase">
            {d.howA}
            <br />
            {d.howB}
            <br />
            <span className="text-flame">{d.howC}</span>
          </h2>
          <p className="mt-8 max-w-sm text-paper/60">{d.howBody}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {d.flow.map(([title, body], i) => (
            <div key={title} className="card space-y-3">
              <span className="display text-4xl text-flame">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="text-lg font-semibold">{title}</h3>
              <p className="text-sm text-ink/65">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Privacy callout */}
      <section className="grid items-center gap-6 rounded-[2rem] bg-lemon p-8 md:grid-cols-[1fr_auto] md:p-12">
        <div className="space-y-3">
          <p className="eyebrow text-ink/60">{d.privacyEyebrow}</p>
          <h2 className="display text-[clamp(2.4rem,5vw,4rem)] uppercase">{d.privacyTitle}</h2>
          <p className="max-w-2xl text-ink/70">{d.privacyBody}</p>
        </div>
        <Link href="/company/new" className="btn-dark px-7 py-3.5 text-base">
          {d.privacyCta}
        </Link>
      </section>
    </div>
  );
}
