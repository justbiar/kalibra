"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { useConnect, useConnection, useConnectors } from "wagmi";
import { CHAIN } from "@/lib/chain";
import { erc20Abi, kalibraPoolAbi } from "@/lib/abi";
import { EXPLORER, POOL_ADDRESS, USDC_ADDRESS } from "@/lib/wagmi";
import { useUsdc } from "@/lib/hooks";
import { useNow } from "@/lib/useNow";
import { poolStatus, stakeAmount, timeLeft, usd, useGithubLink, useOrcidLink, useProfile, useStake, type PoolSummary } from "@/lib/market";
import { Badge, Progress } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { GetUsdcLink, EnterDemoButton } from "@/components/DemoBar";
import { DEMO, demoWallets, setDemoRole } from "@/lib/demo";
import { useQueryClient } from "@tanstack/react-query";
import { ACCESS, accessOf } from "@/lib/access";
import { TxButton } from "@/components/TxButton";

export function ApplyPanel({ pool: p, onClose }: { pool: PoolSummary; onClose: () => void }) {
  const l = p.listing!;
  const { address } = useConnection();
  const connectors = useConnectors();
  const { connect, isPending: connecting } = useConnect();
  const profile = useProfile(address);
  const github = useGithubLink(address);
  const orcid = useOrcidLink(address);
  const stake = useStake(p.id);
  const usdc = useUsdc();
  const now = useNow();
  const qc = useQueryClient();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const amount = stakeAmount(p.minStake);
  const access = accessOf(l);
  const accessMet = access === "open" || (access === "github" ? Boolean(github.data?.link) : Boolean(orcid.data?.link));
  const verified = [github.data?.link && `GitHub @${github.data.link.login}`, orcid.data?.link && `ORCID ${orcid.data.link.orcid}`]
    .filter(Boolean)
    .join(" and ");
  const staked = (stake.data ?? 0n) > 0n;
  const status = poolStatus(p, now);
  const open = status.tone === "open";
  const steps = [
    { done: Boolean(address), title: "Connect a wallet", text: "Your wallet is your account. No email or password." },
    {
      done: Boolean(profile.data),
      title: "Expert profile",
      text: profile.data
        ? `${profile.data.name} · ${verified ? `${verified} verified` : profile.data.headline}`
        : "Name, headline and skills. Reused for every project.",
    },
    ...(access === "open"
      ? []
      : [
          {
            done: accessMet,
            title: access === "github" ? "Verify your GitHub account" : "Verify your ORCID iD",
            text: accessMet ? "Verified. This project accepts you." : ACCESS[access].text,
          },
        ]),
    { done: staked, title: `Stake ${usd(amount)} USDC`, text: "Refunded when the project ends, unless you fail hidden quality checks." },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const back = `/explore?pool=${p.id}`;

  let cta: ReactNode;
  if (staked) {
    cta = (
      <Link href={`/work/${p.id}`} className="btn w-full py-3">
        Start tasks <Icon name="arrowRight" />
      </Link>
    );
  } else if (!open) {
    cta = <button className="btn w-full py-3" disabled>Not accepting experts</button>;
  } else if (!address) {
    cta = DEMO ? (
      <EnterDemoButton className="btn w-full py-3" label="Enter demo to apply" />
    ) : (
      <button
        className="btn w-full py-3"
        disabled={connecting || !connectors[0]}
        onClick={() => connect({ connector: connectors[0], chainId: CHAIN.id })}
      >
        {connecting ? "Connecting…" : "Connect wallet to apply"}
      </button>
    );
  } else if (DEMO && demoWallets().role === "company") {
    cta = (
      <button
        className="btn w-full py-3"
        onClick={() => {
          setDemoRole("expert");
          qc.invalidateQueries();
        }}
      >
        Switch to the demo expert to apply <Icon name="arrowRight" />
      </button>
    );
  } else if (!profile.data) {
    cta = (
      <Link href={`/profile?next=${encodeURIComponent(back)}`} className="btn w-full py-3">
        {profile.isLoading ? "Checking profile…" : "Complete your profile"}
      </Link>
    );
  } else if (!accessMet) {
    cta = (
      <Link href={`/profile?next=${encodeURIComponent(back)}`} className="btn w-full py-3">
        {access === "github" ? "Verify your GitHub account" : "Verify your ORCID iD"} <Icon name="arrowRight" />
      </Link>
    );
  } else if ((usdc.balance ?? 0n) < amount) {
    cta = (
      <GetUsdcLink className="btn w-full py-3">
        Get test USDC to stake {!DEMO && <Icon name="external" />}
      </GetUsdcLink>
    );
  } else if ((usdc.allowance ?? 0n) < amount) {
    cta = (
      <TxButton
        full
        label={`Approve ${usd(amount)} USDC`}
        request={() => ({ address: USDC_ADDRESS, abi: erc20Abi, functionName: "approve", args: [POOL_ADDRESS as `0x${string}`, amount] })}
        onConfirmed={() => usdc.refetch()}
      />
    );
  } else {
    cta = (
      <TxButton
        full
        label={`Stake ${usd(amount)} USDC and join`}
        request={() => ({ address: POOL_ADDRESS as `0x${string}`, abi: kalibraPoolAbi, functionName: "stake", args: [BigInt(p.id), amount] })}
        onConfirmed={() => {
          usdc.refetch();
          stake.refetch();
        }}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button aria-label="Close" className="absolute inset-0 bg-ink/30 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-xl flex-col bg-canvas shadow-2xl">
        <div className="flex items-center justify-between border-b border-ink/10 bg-paper px-6 py-4">
          <span className="text-sm text-ink/55">Project #{p.id}</span>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-ink/5" aria-label="Close panel">
            <Icon name="close" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-ink text-lg font-semibold text-paper">
                {l.companyName.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <div className="text-sm text-ink/60">{l.companyName}</div>
                <h2 className="text-2xl font-semibold leading-tight">{l.title}</h2>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {status.label && <Badge tone={status.tone}>{status.label}</Badge>}
              <Badge tone="violet">{l.category}</Badge>
              <Badge tone={access === "open" ? "open" : "warn"}>{ACCESS[access].short}</Badge>
              <Badge>
                <Icon name="clock" className="h-3 w-3" /> {timeLeft(p.endTime, now)}
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-paper p-4 text-center">
              <Metric k="Per answer" v={`${usd(p.ratePerTask)} USDC`} />
              <Metric k="Tasks" v={String(p.taskCount)} />
              <Metric k="Escrowed" v={`${usd(p.budget)} USDC`} />
            </div>
          </div>

          <section className="space-y-3 rounded-2xl border border-ink/10 bg-paper p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Application</h3>
              <span className="text-xs text-ink/55">
                {doneCount} of {steps.length} steps completed
              </span>
            </div>
            <Progress value={doneCount} max={steps.length} />
            <ol className="space-y-3 pt-1">
              {steps.map((s, i) => (
                <li key={s.title} className="flex gap-3">
                  <span
                    className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                      s.done ? "bg-mint text-white" : "border border-ink/20 text-ink/50"
                    }`}
                  >
                    {s.done ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{s.title}</div>
                    <div className="truncate text-xs text-ink/55">{s.text}</div>
                  </div>
                  {i === 1 && s.done && (
                    <Link href={`/profile?next=${encodeURIComponent(back)}`} className="ml-auto text-xs text-ink/55 underline">
                      Edit
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </section>

          <Section title="About the project">
            <p className="whitespace-pre-wrap">{l.description}</p>
          </Section>
          {l.requirements && (
            <Section title="Who should apply">
              <p className="whitespace-pre-wrap">{l.requirements}</p>
            </Section>
          )}
          <Section title="Contract and payment terms">
            <ul className="space-y-2">
              <Term k="Pay" v={`${usd(p.ratePerTask)} USDC for every accepted answer`} />
              <Term k="Stake" v={`${usd(amount)} USDC, returned after the project ends`} />
              <Term k="Quality checks" v="Some tasks are hidden checks with a known answer. A wrong answer there slashes the stake." />
              <Term k="Payouts" v={`Posted as a Merkle root. The company can veto it for ${Math.round(p.challengeWindow / 60) || 1} min, at most twice per project, then you claim it yourself.`} />
              <Term k="Ends" v={now > 0n ? new Date(p.endTime * 1000).toLocaleString() : ""} />
            </ul>
          </Section>
          <a
            className="flex items-center gap-1.5 text-xs text-ink/50 underline"
            href={`${EXPLORER}/address/${POOL_ADDRESS}`}
            target="_blank"
            rel="noreferrer"
          >
            Escrow contract on Snowtrace <Icon name="external" className="h-3 w-3" />
          </a>
        </div>

        {/* On the demo site the fixed demo bar sits at the bottom; keep the button above it. */}
        <div className={`border-t border-ink/10 bg-paper px-6 pt-4 ${DEMO ? "pb-20" : "pb-4"}`}>{cta}</div>
      </aside>
    </div>
  );
}

function Metric({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-[11px] text-ink/50">{k}</div>
      <div className="font-semibold">{v}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      <div className="text-sm leading-relaxed text-ink/70">{children}</div>
    </section>
  );
}

function Term({ k, v }: { k: string; v: string }) {
  return (
    <li className="grid grid-cols-[7rem_1fr] gap-3">
      <span className="text-ink/50">{k}</span>
      <span>{v}</span>
    </li>
  );
}
