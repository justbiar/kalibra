import { createConfig, http, injected } from "wagmi";
import { BROWSER_RPC_URL, CHAIN } from "./chain";
import type { Address } from "viem";
import { DEMO, demoProvider } from "./demo";

export const config = createConfig({
  chains: [CHAIN],
  // The demo deployment connects throwaway in-browser wallets instead of an extension (see lib/demo.ts).
  connectors: DEMO
    ? [injected({ target: { id: "kalibraDemo", name: "Kalibra demo wallet", provider: () => demoProvider as never } })]
    : [injected()],
  transports: {
    [CHAIN.id]: http(BROWSER_RPC_URL),
  },
  ssr: true,
});

export const POOL_ADDRESS = (process.env.NEXT_PUBLIC_POOL_ADDRESS || "") as Address | "";
export const USDC_ADDRESS = (process.env.NEXT_PUBLIC_USDC_ADDRESS ||
  "0x5425890298aed601595a70AB815c96711a31Bc65") as Address; // Circle test USDC on Fuji
export const USDC_DECIMALS = 6;
export { EXPLORER } from "./chain";

declare module "wagmi" {
  interface Register {
    config: typeof config;
  }
}
