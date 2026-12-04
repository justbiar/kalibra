import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { readFileSync } from "node:fs";
import path from "node:path";

const nextConfig: NextConfig = {
  // Cache Components are off: OpenNext on Cloudflare does not fully support them yet.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

/**
 * Local `next dev` only: use the repo-root .env deployer key as the operator key.
 * It is kept out of web/ on purpose, because the Cloudflare build bundles every web/.env* file.
 * Also picks up the AI keys the GitHub OAuth App and the ORCID client credentials from the same file.
 * In production they are all Worker secrets (`wrangler secret put <NAME>`).
 */
function loadDevOperatorKey() {
  try {
    const env = readFileSync(path.join(process.cwd(), "..", ".env"), "utf8");
    const key = process.env.OPERATOR_PRIVATE_KEY ? undefined : env.match(/^PRIVATE_KEY=(0x[0-9a-fA-F]{64})\s*$/m)?.[1];
    if (key) process.env.OPERATOR_PRIVATE_KEY = key;
    for (const name of ["ANTHROPIC_API_KEY", "DEEPSEEK_API_KEY", "OPENROUTER_API_KEY", "GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "ORCID_CLIENT_ID", "ORCID_CLIENT_SECRET"]) {
      const v = env.match(new RegExp(`^${name}=(\\S+)\\s*$`, "m"))?.[1];
      if (v && !process.env[name]) process.env[name] = v;
    }
  } catch {
    // no root .env: settle will report that the operator key is missing
  }
}

export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) loadDevOperatorKey();
  return nextConfig;
}
