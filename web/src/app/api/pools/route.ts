import { handle } from "@/server/chain";
import { listPools } from "@/server/pools";

/** Every pool on chain joined with its off-chain listing. Honeypots and task contents are not included. */
export function GET() {
  return handle(async () => ({ pools: await listPools() }));
}
