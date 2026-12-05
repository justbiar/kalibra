import "server-only";
import { HttpError } from "./chain";

/**
 * Company domain verification. A company proves that its wallet controls a domain in one of two ways:
 *  - a DNS TXT record `kalibra-verify=<wallet>` on the domain (read over DNS-over-HTTPS), or
 *  - a file at https://<domain>/.well-known/kalibra.txt that contains the same line.
 * The wallet signs the request, so nobody can attach a domain to someone else's wallet.
 */
export const verifyLine = (address: string) => `kalibra-verify=${address.toLowerCase()}`;

/** Lowercase hostname only: letters, digits, hyphens and dots, ending in a letter TLD. No IPs, ports or paths. */
export function normalizeDomain(input: string): string {
  const d = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "");
  if (d.length > 253 || !/^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*\.[a-z]{2,63}$/.test(d)) {
    throw new HttpError(400, "Enter a domain such as acme.com");
  }
  return d;
}

async function hasTxtRecord(domain: string, line: string): Promise<boolean> {
  const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=TXT`, {
    headers: { accept: "application/dns-json" },
    signal: AbortSignal.timeout(5_000),
  }).catch(() => null);
  if (!res?.ok) return false;
  const json = (await res.json().catch(() => null)) as { Answer?: { type: number; data: string }[] } | null;
  // TXT data comes quoted and may be split into several quoted strings.
  return (json?.Answer ?? []).some((a) => a.type === 16 && a.data.replace(/"\s*"/g, "").replace(/"/g, "").trim().toLowerCase() === line);
}

async function hasWellKnownFile(domain: string, line: string): Promise<boolean> {
  const res = await fetch(`https://${domain}/.well-known/kalibra.txt`, {
    redirect: "error",
    signal: AbortSignal.timeout(5_000),
  }).catch(() => null);
  if (!res?.ok) return false;
  const text = (await res.text().catch(() => "")).slice(0, 10_000);
  return text.split(/\r?\n/).some((l) => l.trim().toLowerCase() === line);
}

export async function checkDomain(domain: string, address: string): Promise<"dns" | "file" | null> {
  const line = verifyLine(address);
  if (await hasTxtRecord(domain, line)) return "dns";
  if (await hasWellKnownFile(domain, line)) return "file";
  return null;
}
