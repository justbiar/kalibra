import "server-only";
import { decodeFunctionData, formatUnits, type Address, type Hash } from "viem";
import { erc20Abi, kalibraPoolAbi } from "@/lib/abi";
import { publicClient } from "@/server/chain";
import { CHAIN, GAS_SYMBOL } from "@/lib/chain";

/** Read-only chain explorer for this deployment's chain, straight from its RPC. Nothing is indexed or stored. */

const POOL = (process.env.NEXT_PUBLIC_POOL_ADDRESS || "").toLowerCase();
const USDC = (process.env.NEXT_PUBLIC_USDC_ADDRESS || "").toLowerCase();

export function label(a?: string | null) {
  if (!a) return null;
  const x = a.toLowerCase();
  if (x === POOL) return "KalibraPool";
  if (x === USDC) return "Demo USDC";
  if (x === "0x253b2784c75e510dd0ff1da844684a1ac0aa5fcf") return "TeleporterMessenger (ICM)";
  if (x === "0x0200000000000000000000000000000000000001") return "Native Minter precompile";
  if (x === "0x0200000000000000000000000000000000000005") return "Warp precompile";
  return null;
}

function method(to: string | null, input: `0x${string}`) {
  if (!to || input === "0x") return input === "0x" ? "Transfer" : "Contract creation";
  for (const abi of [kalibraPoolAbi, erc20Abi]) {
    try {
      return decodeFunctionData({ abi, data: input }).functionName;
    } catch {
      // not this ABI
    }
  }
  return input.slice(0, 10);
}

export async function chainInfo() {
  const [block, gasPrice] = await Promise.all([publicClient.getBlock(), publicClient.getGasPrice()]);
  return { chainId: CHAIN.id, name: CHAIN.name, height: block.number, time: Number(block.timestamp), gasPrice, symbol: GAS_SYMBOL };
}

export async function txInfo(hash: Hash) {
  const [tx, receipt] = await Promise.all([publicClient.getTransaction({ hash }), publicClient.getTransactionReceipt({ hash })]);
  const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
  return {
    hash,
    status: receipt.status,
    block: receipt.blockNumber,
    time: Number(block.timestamp),
    from: tx.from,
    to: tx.to ?? receipt.contractAddress ?? null,
    created: receipt.contractAddress ?? null,
    method: method(tx.to ?? null, tx.input),
    value: `${formatUnits(tx.value, 18)} ${GAS_SYMBOL}`,
    fee: `${formatUnits(receipt.gasUsed * receipt.effectiveGasPrice, 18)} ${GAS_SYMBOL}`,
    gasUsed: receipt.gasUsed,
    logs: receipt.logs.length,
  };
}

export async function addressInfo(address: Address) {
  const [balance, code, nonce] = await Promise.all([
    publicClient.getBalance({ address }),
    publicClient.getCode({ address }),
    publicClient.getTransactionCount({ address }),
  ]);
  return { address, balance: `${formatUnits(balance, 18)} ${GAS_SYMBOL}`, contract: !!code && code !== "0x", nonce, label: label(address) };
}
