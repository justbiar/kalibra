"use client";

import { DEMO } from "@/lib/demo";
import { CHAIN_NAME, GAS_SYMBOL, ON_L1 } from "@/lib/chain";

export function FujiNote() {
  if (DEMO && ON_L1) {
    return (
      <>
        Running on {CHAIN_NAME}, an Avalanche L1 on Fuji. Gas is {GAS_SYMBOL}, handed out by the platform, so nobody needs AVAX. Payments use Demo USDC, an open test token.
      </>
    );
  }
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
