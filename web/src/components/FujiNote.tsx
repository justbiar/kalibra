"use client";

import { DEMO } from "@/lib/demo";

export function FujiNote() {
  if (DEMO) {
    return (
      <>
        Demo on Avalanche Fuji: a separate KalibraPool paid in Demo USDC, an open test token. Your two wallets live in this browser.
      </>
    );
  }
  return (
    <>
      Avalanche Fuji testnet. Test USDC only, from the{" "}
      <a className="underline" href="https://faucet.circle.com" target="_blank" rel="noreferrer">
        Circle faucet
      </a>
      .
    </>
  );
}
