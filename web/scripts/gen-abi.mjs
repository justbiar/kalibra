// Regenerates src/lib/abi.ts from the Foundry build output. Run `forge build` in ../contracts first.
import { readFileSync, writeFileSync } from "node:fs";
const out = (n) => JSON.parse(readFileSync(new URL(`../../contracts/out/${n}.sol/${n}.json`, import.meta.url))).abi;
const pool = out("KalibraPool");
const erc20 = out("MockUSDC").filter((x) => ["approve", "allowance", "balanceOf", "decimals", "faucet", "symbol"].includes(x.name));
writeFileSync(
  new URL("../src/lib/abi.ts", import.meta.url),
  `// Generated from contracts/out by \`pnpm abi\` (see package.json). Do not edit by hand.\nexport const kalibraPoolAbi = ${JSON.stringify(pool, null, 2)} as const;\n\nexport const erc20Abi = ${JSON.stringify(erc20, null, 2)} as const;\n`,
);
