"use client";

import { DEMO } from "@/lib/demo";
import { CHAIN_NAME, GAS_SYMBOL, ON_L1 } from "@/lib/chain";
import { useTx } from "@/lib/i18n";

export function FujiNote() {
  const tx = useTx();
  if (DEMO && ON_L1) {
    return (
      <>
        {tx(
          `Running on ${CHAIN_NAME}, an Avalanche L1 on Fuji. Gas is ${GAS_SYMBOL}, handed out by the platform, so nobody needs AVAX. Payments use Demo USDC, an open test token.`,
          `${CHAIN_NAME} üzerinde, Fuji'de bir Avalanche L1. Gas ${GAS_SYMBOL}, platform dağıtır, kimsenin AVAX'a ihtiyacı yok. Ödemeler açık bir test token'ı olan Demo USDC ile.`,
        )}
      </>
    );
  }
  if (DEMO) {
    return (
      <>
        {tx(
          "Demo on Avalanche Fuji: a separate KalibraPool paid in Demo USDC, an open test token. Your two wallets live in this browser.",
          "Avalanche Fuji'de demo: açık bir test token'ı olan Demo USDC ile ödeyen ayrı bir KalibraPool. İki cüzdanın bu tarayıcıda duruyor.",
        )}
      </>
    );
  }
  return (
    <>
      {tx("Avalanche Fuji testnet. Test USDC only, from the", "Avalanche Fuji test ağı. Sadece test USDC'si,")}{" "}
      <a className="underline" href="https://faucet.circle.com" target="_blank" rel="noreferrer">
        {tx("Circle faucet", "Circle faucet'inden")}
      </a>
      .
    </>
  );
}
