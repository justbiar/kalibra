import { createConfig, http, injected } from "wagmi";
import { avalancheFuji } from "viem/chains";
import type { Address } from "viem";

export const config = createConfig({
  chains: [avalancheFuji],
  connectors: [injected()],
  transports: {
    [avalancheFuji.id]: http(process.env.NEXT_PUBLIC_FUJI_RPC_URL || "https://api.avax-test.network/ext/bc/C/rpc"),
  },
  ssr: true,
});

export const POOL_ADDRESS = (process.env.NEXT_PUBLIC_POOL_ADDRESS || "") as Address | "";
export const USDC_ADDRESS = (process.env.NEXT_PUBLIC_USDC_ADDRESS ||
  "0x5425890298aed601595a70AB815c96711a31Bc65") as Address; // Circle test USDC on Fuji
export const USDC_DECIMALS = 6;
export const EXPLORER = "https://testnet.snowtrace.io";

declare module "wagmi" {
  interface Register {
    config: typeof config;
  }
}
