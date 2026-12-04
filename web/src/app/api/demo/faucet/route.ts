import type { NextRequest } from "next/server";
import { erc20Abi, isAddress, parseEther, parseUnits, type Address, type Hex } from "viem";
import { handle, HttpError, operatorClient, publicClient } from "@/server/chain";
import { kv } from "@/server/store";

/**
 * Demo deployment only: tops up the visitor's two throwaway wallets with Fuji AVAX for gas and
 * Demo USDC (an open test token, not Circle's USDC). Paid from the operator wallet, so it is capped.
 */
const DEMO = process.env.NEXT_PUBLIC_DEMO_MODE === "1";
const USDC = process.env.NEXT_PUBLIC_USDC_ADDRESS as Address;
const mintAbi = [
  { type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [] },
] as const;

const GAS_GIFT = parseEther("0.03");
const GAS_FLOOR = parseEther("0.015");
const USDC_GIFT = parseUnits("200", 6);
const USDC_FLOOR = parseUnits("50", 6);
const OPERATOR_RESERVE = parseEther("0.05"); // kept for settlement transactions
const PER_IP_PER_DAY = 8; // funded addresses
const GLOBAL_PER_DAY = 40;

export function POST(req: NextRequest) {
  return handle(async () => {
    if (!DEMO) throw new HttpError(404, "The faucet exists only on the demo deployment");
    const { addresses } = (await req.json()) as { addresses?: unknown };
    if (!Array.isArray(addresses) || addresses.length === 0 || addresses.length > 2 || !addresses.every((a) => typeof a === "string" && isAddress(a))) {
      throw new HttpError(400, "Send one or two addresses");
    }
    const list = [...new Set((addresses as string[]).map((a) => a.toLowerCase()))] as Address[];

    // Work out what each wallet is missing.
    const needs = await Promise.all(
      list.map(async (a) => {
        const [avax, usdc] = await Promise.all([
          publicClient.getBalance({ address: a }),
          publicClient.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [a] }),
        ]);
        return { a, gas: avax < GAS_FLOOR, usdc: usdc < USDC_FLOOR };
      }),
    );
    const todo = needs.filter((n) => n.gas || n.usdc);
    if (todo.length === 0) return { funded: [] };

    const day = new Date().toISOString().slice(0, 10);
    const ip = req.headers.get("cf-connecting-ip") ?? "local";
    const ipKey = `demo-faucet:${day}:${ip}`;
    const allKey = `demo-faucet:${day}:all`;
    const [byIp, all] = await Promise.all([kv.get<number>(ipKey), kv.get<number>(allKey)]);
    const fresh = todo.filter((n) => n.gas).length;
    if ((byIp ?? 0) + fresh > PER_IP_PER_DAY) throw new HttpError(429, "Demo faucet limit reached for today. Use Reset sparingly, or come back tomorrow.");
    if ((all ?? 0) + fresh > GLOBAL_PER_DAY) throw new HttpError(429, "The demo faucet is empty for today.");

    const op = operatorClient();
    const opBalance = await publicClient.getBalance({ address: op.account.address });
    if (opBalance < OPERATOR_RESERVE + GAS_GIFT * BigInt(fresh)) throw new HttpError(503, "The demo faucet is out of test AVAX. Try again later.");
    await Promise.all([kv.set(ipKey, (byIp ?? 0) + fresh), kv.set(allKey, (all ?? 0) + fresh)]);

    // One nonce sequence, sent back to back, then wait for all of them.
    let nonce = await publicClient.getTransactionCount({ address: op.account.address, blockTag: "pending" });
    const hashes: Hex[] = [];
    for (const n of todo) {
      if (n.gas) hashes.push(await op.sendTransaction({ to: n.a, value: GAS_GIFT, nonce: nonce++ }));
      if (n.usdc) hashes.push(await op.writeContract({ address: USDC, abi: mintAbi, functionName: "mint", args: [n.a, USDC_GIFT], nonce: nonce++ }));
    }
    await Promise.all(hashes.map((hash) => publicClient.waitForTransactionReceipt({ hash })));
    return { funded: todo.map((n) => n.a), txs: hashes };
  });
}
