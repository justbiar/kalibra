"use client";

import { useTx } from "@/lib/i18n";
import { Icon } from "./Icon";

/** "✓ acme.com" next to a company name: the company wallet proved it controls this domain. */
export function VerifiedDomain({ domain }: { domain: string | null | undefined }) {
  const tx = useTx();
  if (!domain) return null;
  return (
    <span
      className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-full bg-mint/12 px-1.5 py-0.5 text-[11px] font-medium text-mint"
      title={tx(`The company wallet proved it controls ${domain}`, `Şirket cüzdanı ${domain} alan adının sahibi olduğunu kanıtladı`)}
    >
      <Icon name="check" /> {domain}
    </span>
  );
}
