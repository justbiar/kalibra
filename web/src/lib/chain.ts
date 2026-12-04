import { defineChain, type Chain } from "viem";
import { avalancheFuji } from "viem/chains";

/**
 * The chain this deployment runs on, chosen at build time.
 * Default: Avalanche Fuji C-Chain. The kalibra-l1 deployment sets NEXT_PUBLIC_CHAIN_ID and friends to run
 * the same app on Kalibra L1, an Avalanche L1 on Fuji whose gas token (KALI) the platform hands out,
 * so experts never need to hold AVAX.
 */
const id = Number(process.env.NEXT_PUBLIC_CHAIN_ID || avalancheFuji.id);

export const ON_L1 = id !== avalancheFuji.id;
export const RPC_URL = process.env.NEXT_PUBLIC_FUJI_RPC_URL || avalancheFuji.rpcUrls.default.http[0];
/** What the browser uses: a same-origin proxy (app/api/rpc) when set, so a rate-limited node cannot break CORS. */
export const BROWSER_RPC_URL = process.env.NEXT_PUBLIC_BROWSER_RPC_URL || RPC_URL;
export const GAS_SYMBOL = process.env.NEXT_PUBLIC_GAS_SYMBOL || "AVAX";
export const EXPLORER = process.env.NEXT_PUBLIC_EXPLORER_URL || "https://testnet.snowtrace.io";
export const CHAIN_NAME = ON_L1 ? process.env.NEXT_PUBLIC_CHAIN_NAME || "Kalibra L1" : "Avalanche Fuji";
export const NETWORK_LABEL = ON_L1 ? `${CHAIN_NAME} (chain ${id}), an Avalanche L1 on Fuji` : "Avalanche Fuji testnet (43113)";

export const CHAIN: Chain = ON_L1
  ? defineChain({
      id,
      name: CHAIN_NAME,
      nativeCurrency: { name: GAS_SYMBOL, symbol: GAS_SYMBOL, decimals: 18 },
      rpcUrls: { default: { http: [RPC_URL] } },
      blockExplorers: { default: { name: "Explorer", url: EXPLORER } },
      testnet: true,
    })
  : avalancheFuji;
