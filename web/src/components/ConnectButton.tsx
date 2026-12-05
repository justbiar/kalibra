"use client";

import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { useT } from "@/lib/i18n";
import { CHAIN, CHAIN_NAME } from "@/lib/chain";
import { DEMO } from "@/lib/demo";
import { EnterDemoButton } from "./DemoBar";

export function ConnectButton() {
  const { address, isConnected, chainId } = useConnection();
  const connectors = useConnectors();
  const { connect, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();
  const t = useT();

  if (!isConnected) {
    if (DEMO) return <EnterDemoButton />;
    return (
      <button
        className="btn"
        disabled={isPending || !connectors[0]}
        onClick={() => connect({ connector: connectors[0], chainId: CHAIN.id })}
      >
        {isPending ? t.connecting : t.connect}
      </button>
    );
  }

  if ((chainId as number | undefined) !== CHAIN.id) {
    return (
      <button
        className="btn-dark"
        onClick={() => switchChain({ chainId: CHAIN.id })}
      >
        {t.switchTo} {CHAIN_NAME}
      </button>
    );
  }

  return (
    <button
      className="btn-dark font-mono"
      onClick={() => disconnect()}
      title={t.disconnect}
    >
      {address?.slice(0, 6)}…{address?.slice(-4)}
    </button>
  );
}
