import "server-only";
import { BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient, defineChain, http, verifyMessage, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { avalancheFuji } from "viem/chains";
import { kalibraPoolAbi } from "@/lib/abi";
import { actionMessage, SIGNATURE_TTL_MS, type SignedAction } from "@/lib/signing";

const rpc = process.env.RPC_URL || process.env.NEXT_PUBLIC_FUJI_RPC_URL || avalancheFuji.rpcUrls.default.http[0];
const chainId = Number(process.env.CHAIN_ID || avalancheFuji.id);
const chain =
  chainId === avalancheFuji.id
    ? avalancheFuji
    : defineChain({
        id: chainId,
        name: "local",
        nativeCurrency: { name: "AVAX", symbol: "AVAX", decimals: 18 },
        rpcUrls: { default: { http: [rpc] } },
      });

export const POOL = (process.env.POOL_ADDRESS || process.env.NEXT_PUBLIC_POOL_ADDRESS) as Address;

export const publicClient = createPublicClient({ chain, transport: http(rpc) });

export function operatorClient() {
  const pk = process.env.OPERATOR_PRIVATE_KEY as Hex | undefined;
  if (!pk) throw new HttpError(500, "OPERATOR_PRIVATE_KEY is not configured on the server");
  return createWalletClient({ account: privateKeyToAccount(pk), chain, transport: http(rpc) });
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function readPool(poolId: bigint) {
  try {
    return await publicClient.readContract({ address: POOL, abi: kalibraPoolAbi, functionName: "getPool", args: [poolId] });
  } catch (e) {
    const reverted = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
    if (reverted instanceof ContractFunctionRevertedError && reverted.data?.errorName === "UnknownPool") {
      throw new HttpError(404, "Unknown pool");
    }
    throw e;
  }
}

export function readStake(poolId: bigint, account: Address) {
  return publicClient.readContract({
    address: POOL,
    abi: kalibraPoolAbi,
    functionName: "stakeOf",
    args: [poolId, account],
  });
}

/** Checks that `signature` is `account` signing this exact action, pool, payload and a fresh timestamp. */
export async function requireSignature(args: {
  action: SignedAction;
  poolId: string;
  payload: unknown;
  ts: number;
  account: Address;
  signature: Hex;
}) {
  if (!Number.isFinite(args.ts) || Math.abs(Date.now() - args.ts) > SIGNATURE_TTL_MS) {
    throw new HttpError(401, "Signature expired, sign again");
  }
  const ok = await verifyMessage({
    address: args.account,
    message: actionMessage(args.action, args.poolId, args.payload, args.ts),
    signature: args.signature,
  }).catch(() => false); // malformed signatures throw
  if (!ok) throw new HttpError(401, "Bad signature");
}

export function parsePoolId(id: string): bigint {
  if (!/^\d+$/.test(id) || id === "0") throw new HttpError(400, "Bad pool id");
  return BigInt(id);
}

export async function handle(fn: () => Promise<unknown>) {
  try {
    return Response.json(await fn());
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    console.error(e);
    const msg = e instanceof Error ? (e as Error & { shortMessage?: string }).shortMessage || e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}
