"use client";

import { useEffect, type ReactNode } from "react";
import { QuizSection, useQuiz } from "./QuizSection";
import { VerifiedDomain } from "@/components/VerifiedDomain";
import { useTx } from "@/lib/i18n";
import { CompanyAvatar } from "@/components/CompanyAvatar";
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
  const tx = useTx();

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
    .join(tx(" and ", " ve "));
  const staked = (stake.data ?? 0n) > 0n;
  const quiz = useQuiz(p.id, address, p.hasQuiz && Boolean(address));
  const quizPassed = !p.hasQuiz || Boolean(quiz.data?.result?.passed);
  const hourly = p.payMode === "hour";
  const status = poolStatus(p, now);
  const open = status.tone === "open";
  const steps = [
    { done: Boolean(address), title: tx("Connect a wallet", "Cüzdan bağla"), text: tx("Your wallet is your account. No email or password.", "Cüzdanın hesabındır. E-posta ya da şifre yok.") },
    {
      done: Boolean(profile.data),
      title: tx("Expert profile", "Uzman profili"),
      text: profile.data
        ? `${profile.data.name} · ${verified ? `${verified} ${tx("verified", "doğrulandı")}` : profile.data.headline}`
        : tx("Name, headline and skills. Reused for every project.", "Ad, unvan ve beceriler. Her projede yeniden kullanılır."),
    },
    ...(access === "open"
      ? []
      : [
          {
            done: accessMet,
            title: access === "github" ? tx("Verify your GitHub account", "GitHub hesabını doğrula") : tx("Verify your ORCID iD", "ORCID iD'ni doğrula"),
            text: accessMet ? tx("Verified. This project accepts you.", "Doğrulandı. Bu proje seni kabul ediyor.") : tx(ACCESS[access].text),
          },
        ]),
    ...(p.hasQuiz
      ? [
          {
            done: quizPassed,
            title: tx("Pass the qualification test", "Yetkinlik testini geç"),
            text: tx("A short multiple-choice test. Unpaid, and failing costs nothing.", "Kısa bir çoktan seçmeli test. Ödemesiz, kalmanın bedeli yok."),
          },
        ]
      : []),
    { done: staked, title: tx(`Stake ${usd(amount)} USDC`, `${usd(amount)} USDC stake et`), text: tx("Refunded when the project ends, unless you fail hidden quality checks.", "Gizli kalite kontrollerinde hile yapmazsan proje bitince geri ödenir.") },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const back = `/explore?pool=${p.id}`;

  let cta: ReactNode;
  if (staked) {
    cta = (
      <Link href={`/work/${p.id}`} className="btn w-full py-3">
        {tx("Start tasks", "Görevlere başla")} <Icon name="arrowRight" />
      </Link>
    );
  } else if (!open) {
    cta = <button className="btn w-full py-3" disabled>{tx("Not accepting experts", "Uzman almıyor")}</button>;
  } else if (!address) {
    cta = DEMO ? (
      <EnterDemoButton className="btn w-full py-3" label={tx("Enter demo to apply", "Başvurmak için demoya gir")} />
    ) : (
      <button
        className="btn w-full py-3"
        disabled={connecting || !connectors[0]}
        onClick={() => connect({ connector: connectors[0], chainId: CHAIN.id })}
      >
        {connecting ? tx("Connecting…", "Bağlanıyor…") : tx("Connect wallet to apply", "Başvurmak için cüzdan bağla")}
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
        {tx("Switch to the demo expert to apply", "Başvurmak için demo uzmana geç")} <Icon name="arrowRight" />
      </button>
    );
  } else if (!profile.data) {
    cta = (
      <Link href={`/profile?next=${encodeURIComponent(back)}`} className="btn w-full py-3">
        {profile.isLoading ? tx("Checking profile…", "Profil kontrol ediliyor…") : tx("Complete your profile", "Profilini tamamla")}
      </Link>
    );
  } else if (!accessMet) {
    cta = (
      <Link href={`/profile?next=${encodeURIComponent(back)}`} className="btn w-full py-3">
        {access === "github" ? tx("Verify your GitHub account", "GitHub hesabını doğrula") : tx("Verify your ORCID iD", "ORCID iD'ni doğrula")} <Icon name="arrowRight" />
      </Link>
    );
  } else if (!quizPassed) {
    cta = (
      <a href="#quiz" className="btn w-full py-3">
        {tx("Take the qualification test first", "Önce yetkinlik testini çöz")} <Icon name="arrowRight" />
      </a>
    );
  } else if ((usdc.balance ?? 0n) < amount) {
    cta = (
      <GetUsdcLink className="btn w-full py-3">
        {tx("Get test USDC to stake", "Stake için test USDC'si al")} {!DEMO && <Icon name="external" />}
      </GetUsdcLink>
    );
  } else if ((usdc.allowance ?? 0n) < amount) {
    cta = (
      <TxButton
        full
        label={tx(`Approve ${usd(amount)} USDC`, `${usd(amount)} USDC onayla`)}
        request={() => ({ address: USDC_ADDRESS, abi: erc20Abi, functionName: "approve", args: [POOL_ADDRESS as `0x${string}`, amount] })}
        onConfirmed={() => usdc.refetch()}
      />
    );
  } else {
    cta = (
      <TxButton
        full
        label={tx(`Stake ${usd(amount)} USDC and join`, `${usd(amount)} USDC stake et ve katıl`)}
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
          <span className="text-sm text-ink/55">{tx("Project", "Proje")} #{p.id}</span>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-ink/5" aria-label="Close panel">
            <Icon name="close" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <CompanyAvatar name={l.companyName} company={p.company} className="h-11 w-11 text-lg" />
              <div>
                <div className="flex flex-wrap items-center gap-1.5 text-sm text-ink/60">
                  {l.companyName} <VerifiedDomain domain={p.companyDomain} />
                </div>
                <h2 className="text-2xl font-semibold leading-tight">{l.title}</h2>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {status.label && <Badge tone={status.tone}>{tx(status.label)}</Badge>}
              <Badge tone="violet">{l.category}</Badge>
              {hourly && <Badge tone="violet">{tx("Hourly", "Saatlik")}</Badge>}
              {p.hasQuiz && <Badge>{tx("Qualification test", "Yetkinlik testi")}</Badge>}
              <Badge tone={access === "open" ? "open" : "warn"}>{tx(ACCESS[access].short)}</Badge>
              <Badge>
                <Icon name="clock" className="h-3 w-3" /> {tx(timeLeft(p.endTime, now))}
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-paper p-4 text-center">
              <Metric k={hourly ? tx("Per hour", "Saatlik") : tx("Per answer", "Cevap başı")} v={`${usd(p.ratePerTask)} USDC`} />
              <Metric k={tx("Tasks", "Görev")} v={String(p.taskCount)} />
              <Metric k={tx("Escrowed", "Escrow'da")} v={`${usd(p.budget)} USDC`} />
            </div>
          </div>

          <section className="space-y-3 rounded-2xl border border-ink/10 bg-paper p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">{tx("Application", "Başvuru")}</h3>
              <span className="text-xs text-ink/55">
                {tx(`${doneCount} of ${steps.length} steps completed`, `${steps.length} adımdan ${doneCount} tamam`)}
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
                      {tx("Edit", "Düzenle")}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </section>
          {p.hasQuiz && address && profile.data && accessMet && !staked && <QuizSection poolId={p.id} address={address} />}

          <Section title={tx("About the project", "Proje hakkında")}>
            <p className="whitespace-pre-wrap">{l.description}</p>
          </Section>
          {l.requirements && (
            <Section title={tx("Who should apply", "Kimler başvurmalı")}>
              <p className="whitespace-pre-wrap">{l.requirements}</p>
            </Section>
          )}
          <Section title={tx("Contract and payment terms", "Kontrat ve ödeme koşulları")}>
            <ul className="space-y-2">
              <Term k={tx("Pay", "Ödeme")} v={
                  p.payMode === "hour"
                    ? tx(`${usd(p.ratePerTask)} USDC per hour of active work, at most 10 minutes per answer`, `Aktif çalışma saati başına ${usd(p.ratePerTask)} USDC, cevap başına en fazla 10 dakika`)
                    : tx(`${usd(p.ratePerTask)} USDC for every accepted answer`, `Kabul edilen her cevap için ${usd(p.ratePerTask)} USDC`)
                } />
              <Term k={tx("Stake", "Stake")} v={tx(`${usd(amount)} USDC, returned after the project ends`, `${usd(amount)} USDC, proje bitince geri ödenir`)} />
              <Term k={tx("Quality checks", "Kalite kontrolü")} v={tx("Some tasks are hidden checks with a known answer. A wrong one there is not paid. The stake is cut only by the contract's own rule: at least 3 checks, 2 of them wrong, accuracy under 80%. The cut stake never goes to the company.", "Bazı görevler cevabı bilinen gizli kontrollerdir. Orada yanlış cevap ödenmez. Stake'i yalnızca kontratın kendi kuralı keser: en az 3 kontrol, 2'si yanlış, isabet %80'in altında. Kesilen para şirkete gitmez.")} />
              <Term
                k={tx("Payouts", "Ödemeler")}
                v={tx(
                  `Posted as a Merkle root. The company can veto it for ${Math.round(p.challengeWindow / 60) || 1} min, at most twice per project, then you claim it yourself.`,
                  `Merkle root olarak yazılır. Şirket ${Math.round(p.challengeWindow / 60) || 1} dk içinde, proje başına en fazla iki kez veto edebilir; sonra kazancını kendin çekersin.`,
                )}
              />
              <Term k={tx("Ends", "Bitiş")} v={now > 0n ? new Date(p.endTime * 1000).toLocaleString() : ""} />
            </ul>
          </Section>
          <a
            className="flex items-center gap-1.5 text-xs text-ink/50 underline"
            href={`${EXPLORER}/address/${POOL_ADDRESS}`}
            target="_blank"
            rel="noreferrer"
          >
            {tx("Escrow contract on Snowtrace", "Snowtrace'te escrow kontratı")} <Icon name="external" className="h-3 w-3" />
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
