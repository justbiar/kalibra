import Link from "next/link";
import { DemoCta } from "@/components/DemoBar";
import { LiveStats } from "@/components/LiveStats";

const flow = [
  ["01", "Escrow first", "The company locks the full USDC budget on chain before a single task is opened. No invoices, no net-60."],
  ["02", "Skin in the game", "Experts stake USDC to join. Hidden honeypot tasks with known answers catch bots and careless work."],
  ["03", "Verifiable payouts", "Each epoch the cumulative earnings tree is posted on chain, with every leaf published so anyone can recompute it."],
  ["04", "Challenge, then claim", "The company can veto a root during its challenge window. After that, experts pull USDC straight to their wallet."],
];

const problems = [
  ["Late, opaque pay", "Labeling platforms pay on their own schedule, and workers cannot see how earnings were calculated."],
  ["Accounts frozen without a reason", "A single policy flag can lock months of earnings, with no appeal and no record."],
  ["Bots in the data", "Companies pay for RLHF data and get low-effort or automated answers that poison the model."],
];

export default function Home() {
  return (
    <div className="space-y-24">
      {/* Hero */}
      <section className="grid items-end gap-8 pt-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-7">
          <p className="eyebrow">Payments &amp; stablecoins · Avalanche</p>
          <h1 className="display text-[clamp(3.6rem,10vw,8.5rem)] uppercase">
            Expert feedback.
            <br />
            <span className="text-flame">Paid on chain.</span>
          </h1>
          <p className="max-w-xl text-lg text-ink/70">
            Kalibra is a decentralized RLHF (reinforcement learning from human feedback: experts rate AI answers to train the model) and data labeling market. Budgets sit in USDC escrow, experts stake on their
            own quality, and every payout is verifiable on Avalanche.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/company/new" className="btn px-7 py-3.5 text-base">
              Post a project
            </Link>
            <Link href="/explore" className="btn-ghost px-7 py-3.5 text-base">
              Find paid work
            </Link>
            <DemoCta className="btn-dark px-7 py-3.5 text-base" />
          </div>
        </div>
        <div className="halftone relative aspect-[5/4] overflow-hidden rounded-[2rem]">
          <div className="absolute bottom-5 left-5 right-5 rounded-2xl bg-paper/95 p-4 font-mono text-xs leading-relaxed shadow-lg">
            <div className="mb-1 inline-block rounded-full bg-lemon px-2 py-0.5 text-[10px] uppercase tracking-wider">Example</div>
            <div className="text-ink/50">claim(poolId, cumulative, proof)</div>
            <div>
              <span className="text-mint">✓</span> 12.00 USDC → 0x7099…79C8
            </div>
            <div className="text-ink/50">root finalized · challenge window passed</div>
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
          The people who train AI
          <br />
          <span className="text-violet">deserve better rails.</span>
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          {problems.map(([title, body]) => (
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
            How
            <br />
            Kalibra
            <br />
            <span className="text-flame">works</span>
          </h2>
          <p className="mt-8 max-w-sm text-paper/60">
            One contract holds the money. A Merkle root says who earned what. The company can object, then experts
            claim.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {flow.map(([n, title, body]) => (
            <div key={n} className="card space-y-3">
              <span className="display text-4xl text-flame">{n}</span>
              <h3 className="text-lg font-semibold">{title}</h3>
              <p className="text-sm text-ink/65">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Privacy callout */}
      <section className="grid items-center gap-6 rounded-[2rem] bg-lemon p-8 md:grid-cols-[1fr_auto] md:p-12">
        <div className="space-y-3">
          <p className="eyebrow text-ink/60">Privacy by default</p>
          <h2 className="display text-[clamp(2.4rem,5vw,4rem)] uppercase">Secrets never leave the browser.</h2>
          <p className="max-w-2xl text-ink/70">
            API keys, tokens, emails, phone numbers and IBANs in task data are replaced with [REDACTED] on the
            company&apos;s machine, before upload.
          </p>
        </div>
        <Link href="/company/new" className="btn-dark px-7 py-3.5 text-base">
          Try the redaction
        </Link>
      </section>
    </div>
  );
}
