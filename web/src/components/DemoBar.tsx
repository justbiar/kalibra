"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTx } from "@/lib/i18n";
import { useT } from "@/lib/i18n";
import { formatUnits } from "viem";
import { useBalance, useConnect, useConnection, useConnectors } from "wagmi";
import { CHAIN, CHAIN_NAME, GAS_SYMBOL, ON_L1 } from "@/lib/chain";
import { useQueryClient } from "@tanstack/react-query";
import {
  DEMO,
  demoWallets,
  ensureDemoProfile,
  fundDemoWallets,
  resetDemoWallets,
  setDemoRole,
  type DemoRole,
} from "@/lib/demo";
import { useUsdc } from "@/lib/hooks";

/** Fixed bar on the demo deployment: who you are, your balances, role switch, top up. */
export function DemoBar() {
  const { address, isConnected } = useConnection();
  const [status, setStatus] = useState("");
  // Folded to a small pill on request (remembered), so the bar never hides the page on a phone.
  // Read on the client only; the bar renders nothing before hydration, so the server value never shows.
  const [folded, setFolded] = useState(() => typeof window !== "undefined" && localStorage.getItem("kalibra-demo-bar") === "folded");
  const fold = (v: boolean) => {
    setFolded(v);
    localStorage.setItem("kalibra-demo-bar", v ? "folded" : "open");
  };
  const usdc = useUsdc();
  const avax = useBalance({ address, query: { enabled: Boolean(address) } });
  const qc = useQueryClient();
  // Render only after hydration: the demo wallets live in localStorage, which the server cannot see.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  // wagmi reconnects the demo wallet by itself on a first visit; fund it once when it is empty.
  const funding = useRef(false);
  const tx = useTx();
  const empty = avax.data?.value === 0n;
  useEffect(() => {
    if (!DEMO || !empty || funding.current) return;
    funding.current = true;
    Promise.all([fundDemoWallets(), ensureDemoProfile()])
      .then(() => qc.invalidateQueries())
      .catch(() => (funding.current = false));
  }, [empty, qc]);

  if (!DEMO || !mounted) return null;
  // The active role lives in localStorage; switching emits accountsChanged, which re-renders via `address`.
  const role: DemoRole =
    isConnected && address ? demoWallets().role : "company";

  const switchTo = (r: DemoRole) => {
    setDemoRole(r);
    qc.invalidateQueries();
  };

  if (folded) {
    return (
      <>
        <div aria-hidden className="h-14 shrink-0" />
        <button
          onClick={() => fold(false)}
          className="fixed bottom-3 right-3 z-50 flex items-center gap-2 rounded-full bg-ink px-3 py-1.5 text-xs text-white shadow-lg"
          aria-label={tx("Show the demo bar", "Demo çubuğunu göster")}
        >
          <span className="rounded-full bg-flame px-2 py-0.5 font-semibold">Demo</span>
          <span className="capitalize text-white/80">{role === "company" ? tx("company", "şirket") : tx("expert", "uzman")}</span>
          <span aria-hidden>▴</span>
        </button>
      </>
    );
  }

  return (
    <>
      {/* Room at the end of every page so the fixed bar never covers the last buttons. */}
      <div aria-hidden className="h-24 shrink-0" />
      <div className="fixed inset-x-0 bottom-3 z-50 flex justify-center px-3">
        <div className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-ink px-4 py-2 text-xs text-white shadow-lg">
          <span className="rounded-full bg-flame px-2 py-0.5 font-semibold">
            Demo
          </span>
          <span className="hidden text-white/70 sm:inline">
            {tx(
              `Throwaway wallets in this browser · Demo USDC is an open test token · real ${ON_L1 ? CHAIN_NAME : "Fuji"} transactions`,
              `Bu tarayıcıda geçici cüzdanlar · Demo USDC açık bir test token'ı · gerçek ${ON_L1 ? CHAIN_NAME : "Fuji"} işlemleri`,
            )}
          </span>
          {isConnected && (
            <>
              <span className="flex overflow-hidden rounded-full border border-white/25">
                {(["company", "expert"] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => switchTo(r)}
                    className={`px-2.5 py-0.5 capitalize ${role === r ? "bg-white text-ink" : "text-white/80 hover:bg-white/10"}`}
                  >
                    {r === "company" ? tx("company", "şirket") : tx("expert", "uzman")}
                  </button>
                ))}
              </span>
              <span className="font-mono text-white/70">
                {usdc.balance !== undefined
                  ? Number(formatUnits(usdc.balance, 6)).toLocaleString()
                  : "…"}{" "}
                dUSDC ·{" "}
                {avax.data
                  ? Number(formatUnits(avax.data.value, 18)).toFixed(3)
                  : "…"}{" "}
                {GAS_SYMBOL}
              </span>
              <button
                className="underline"
                onClick={async () => {
                  setStatus(tx("Topping up…", "Yükleniyor…"));
                  try {
                    const r = await fundDemoWallets();
                    setStatus(r.funded.length ? tx("Topped up", "Yüklendi") : tx("Already funded", "Zaten dolu"));
                    qc.invalidateQueries();
                  } catch (e) {
                    setStatus((e as Error).message);
                  }
                }}
              >
                {tx("Top up", "Bakiye yükle")}
              </button>
              <button
                className="text-white/60 underline"
                onClick={() => {
                  if (
                    confirm(
                      tx(
                        "Start over with two new demo wallets? The current ones and their demo projects are left behind.",
                        "İki yeni demo cüzdanla baştan başlansın mı? Şimdiki cüzdanlar ve demo projeleri geride kalır.",
                      ),
                    )
                  ) {
                    resetDemoWallets();
                    qc.invalidateQueries();
                  }
                }}
              >
                {tx("Reset", "Sıfırla")}
              </button>
            </>
          )}
          {status && <span className="text-white/80">{status}</span>}
          <button onClick={() => fold(true)} className="ml-auto text-white/60 hover:text-white" aria-label={tx("Fold the demo bar", "Demo çubuğunu katla")}>
            ▾
          </button>
        </div>
      </div>
    </>
  );
}

/** Connect button for the demo: no extension, funds both wallets on entry. */
export function EnterDemoButton({
  className = "btn",
  label,
}: {
  className?: string;
  label?: string;
}) {
  const connectors = useConnectors();
  const { connectAsync, isPending } = useConnect();
  const [busy, setBusy] = useState("");
  const qc = useQueryClient();
  const t = useT();
  const tx = useTx();
  return (
    <button
      className={className}
      disabled={isPending || Boolean(busy) || !connectors[0]}
      onClick={async () => {
        setBusy(tx("Opening demo wallets…", "Demo cüzdanları açılıyor…"));
        try {
          await connectAsync({
            connector: connectors[0],
            chainId: CHAIN.id,
          });
          setBusy(tx(`Funding with test ${GAS_SYMBOL} and Demo USDC…`, `Test ${GAS_SYMBOL} ve Demo USDC yükleniyor…`));
          await Promise.all([
            fundDemoWallets().catch(() => null), // the bar's Top up retries
            ensureDemoProfile().catch(() => null),
          ]);
          qc.invalidateQueries();
        } finally {
          setBusy("");
        }
      }}
    >
      {busy || label || t.enterDemo}
    </button>
  );
}

/** "Get test USDC": the demo faucet on the demo deployment, Circle's faucet otherwise. */
export function GetUsdcLink({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const tx = useTx();
  if (!DEMO) {
    return (
      <a
        href="https://faucet.circle.com"
        target="_blank"
        rel="noreferrer"
        className={className}
      >
        {children}
      </a>
    );
  }
  return (
    <button
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await fundDemoWallets();
          qc.invalidateQueries();
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? tx("Sending Demo USDC…", "Demo USDC gönderiliyor…") : children}
    </button>
  );
}

const DEMO_URL = process.env.NEXT_PUBLIC_DEMO_URL || "";

/** Hero call to action: enter the demo here, or on the main site jump to the real-product-or-demo choice. */
export function DemoCta({ className = "btn-ghost" }: { className?: string }) {
  const { isConnected } = useConnection();
  const t = useT();
  if (DEMO)
    return isConnected ? null : (
      <EnterDemoButton className={className} label={t.enterDemoLong} />
    );
  if (!DEMO_URL) return null;
  return (
    <a href="#try" className={className}>
      {t.chooseLong}
    </a>
  );
}

/** Next to the wallet button on the main site: a link to the real-product-or-demo choice on the home page. Hidden on the demo site itself. */
export function NavDemoLink({ className = "btn-ghost" }: { className?: string }) {
  const t = useT();
  if (DEMO || !DEMO_URL) return null;
  return (
    <a href="/#try" className={className}>
      {t.navTry}
    </a>
  );
}
