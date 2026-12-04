"use client";

import { createPublicClient, createWalletClient, http, numberToHex, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { avalancheFuji } from "viem/chains";
import { actionMessage } from "./signing";

/**
 * Demo mode (the separate demo deployment only, NEXT_PUBLIC_DEMO_MODE=1).
 *
 * A visitor gets two throwaway wallets kept in this browser's localStorage: a company and an expert.
 * They act like a normal injected wallet (EIP-1193), sign locally and send real transactions to Fuji,
 * so every step of the product runs on chain without a wallet extension. The demo deployment uses its
 * own KalibraPool with Demo USDC (an open test token), and a faucet funds both wallets with gas and Demo USDC.
 * The keys hold nothing of value and never leave the browser.
 */

export const DEMO = process.env.NEXT_PUBLIC_DEMO_MODE === "1";
export type DemoRole = "company" | "expert";

const STORE = "kalibra-demo-wallets";
const RPC = process.env.NEXT_PUBLIC_FUJI_RPC_URL || avalancheFuji.rpcUrls.default.http[0];

type Stored = { company: Hex; expert: Hex; role: DemoRole };

function load(): Stored {
  const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(STORE);
  if (raw) {
    try {
      return JSON.parse(raw) as Stored;
    } catch {
      // fall through and make new wallets
    }
  }
  const fresh: Stored = { company: generatePrivateKey(), expert: generatePrivateKey(), role: "company" };
  if (typeof localStorage !== "undefined") localStorage.setItem(STORE, JSON.stringify(fresh));
  return fresh;
}

export function demoWallets(): Record<DemoRole, Address> & { role: DemoRole } {
  const s = load();
  return { company: privateKeyToAccount(s.company).address, expert: privateKeyToAccount(s.expert).address, role: s.role };
}

type Listener = (...args: unknown[]) => void;
const listeners = new Map<string, Set<Listener>>();
const emit = (event: string, ...args: unknown[]) => listeners.get(event)?.forEach((l) => l(...args));

function activeAccount() {
  const s = load();
  return privateKeyToAccount(s[s.role]);
}

/** Switch between the demo company and the demo expert; the connected account follows. */
export function setDemoRole(role: DemoRole) {
  const s = load();
  localStorage.setItem(STORE, JSON.stringify({ ...s, role }));
  emit("accountsChanged", [activeAccount().address]);
}

/** Forget both demo wallets (a fresh start); funds on the old ones are abandoned. */
export function resetDemoWallets() {
  localStorage.removeItem(STORE);
  emit("accountsChanged", [activeAccount().address]);
}

const publicClient = createPublicClient({ chain: avalancheFuji, transport: http(RPC) });

type TxParams = { to?: Address; data?: Hex; value?: Hex; gas?: Hex };

/** Minimal EIP-1193 provider over the active demo wallet. */
export const demoProvider = {
  async request({ method, params }: { method: string; params?: unknown[] }): Promise<unknown> {
    const account = activeAccount();
    switch (method) {
      case "eth_requestAccounts":
      case "eth_accounts":
        return [account.address];
      case "eth_chainId":
        return numberToHex(avalancheFuji.id);
      case "wallet_switchEthereumChain":
      case "wallet_addEthereumChain":
        return null;
      case "wallet_requestPermissions":
      case "wallet_getPermissions":
        return [{ parentCapability: "eth_accounts" }];
      case "wallet_revokePermissions":
        return null;
      case "personal_sign": {
        const [message] = params as [Hex, Address];
        return account.signMessage({ message: { raw: message } });
      }
      case "eth_signTypedData_v4": {
        const [, json] = params as [Address, string];
        return account.signTypedData(JSON.parse(json));
      }
      case "eth_sendTransaction": {
        const [tx] = params as [TxParams];
        const wallet = createWalletClient({ account, chain: avalancheFuji, transport: http(RPC) });
        return wallet.sendTransaction({
          to: tx.to,
          data: tx.data,
          value: tx.value ? BigInt(tx.value) : undefined,
          gas: tx.gas ? BigInt(tx.gas) : undefined,
        });
      }
      default:
        return publicClient.request({ method, params } as never);
    }
  },
  on(event: string, listener: Listener) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event)!.add(listener);
  },
  removeListener(event: string, listener: Listener) {
    listeners.get(event)?.delete(listener);
  },
};

const DEMO_PROFILE = {
  name: "Demo Expert",
  headline: "Trying Kalibra on the demo site",
  expertise: ["Solidity", "Machine learning", "Medicine"],
};

/** Gives the demo expert a ready profile, so a visitor can join a project without typing anything. */
export async function ensureDemoProfile() {
  const expert = privateKeyToAccount(load().expert);
  const got = await fetch(`/api/experts/${expert.address}/profile`).then((r) => r.json());
  if (got.profile) return;
  const ts = Date.now();
  const signature = await expert.signMessage({ message: actionMessage("save-profile", "0", DEMO_PROFILE, ts) });
  await fetch(`/api/experts/${expert.address}/profile`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ account: expert.address, ts, signature, payload: DEMO_PROFILE }),
  });
}

/** Ask the demo faucet to top up both wallets with gas and Demo USDC. */
export async function fundDemoWallets(): Promise<{ funded: string[] }> {
  const w = demoWallets();
  const res = await fetch("/api/demo/faucet", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ addresses: [w.company, w.expert] }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `Faucet error ${res.status}`);
  return json;
}
