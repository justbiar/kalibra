"use client";

import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { avalancheFuji } from "viem/chains";

export function ConnectButton() {
  const { address, isConnected, chainId } = useConnection();
  const connectors = useConnectors();
  const { connect, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  if (!isConnected) {
    return (
      <button
        className="btn"
        disabled={isPending || !connectors[0]}
        onClick={() => connect({ connector: connectors[0], chainId: avalancheFuji.id })}
      >
        {isPending ? "Connecting…" : "Connect wallet"}
      </button>
    );
  }

  if ((chainId as number | undefined) !== avalancheFuji.id) {
    return (
      <button
        className="btn-dark"
        onClick={() => switchChain({ chainId: avalancheFuji.id })}
      >
        Switch to Fuji
      </button>
    );
  }

  return (
    <button
      className="btn-dark font-mono"
      onClick={() => disconnect()}
      title="Disconnect"
    >
      {address?.slice(0, 6)}…{address?.slice(-4)}
    </button>
  );
}
