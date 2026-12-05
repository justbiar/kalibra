"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getJson, useSignedPost } from "@/lib/api";
import { useTx } from "@/lib/i18n";
import { Badge } from "@/components/ui";

type DomainRes = { verified: { domain: string; method: "dns" | "file"; verifiedAt: number } | null; line: string };

/** Lets a company prove its wallet controls a domain (DNS TXT record or .well-known file). */
export function DomainCard({ address }: { address: string }) {
  const tx = useTx();
  const qc = useQueryClient();
  const signedPost = useSignedPost();
  const key = ["company-domain", address.toLowerCase()];
  const q = useQuery({ queryKey: key, queryFn: () => getJson<DomainRes>(`/api/company/${address}/domain`) });
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const line = q.data?.line ?? `kalibra-verify=${address.toLowerCase()}`;
  const verified = q.data?.verified;

  async function verify() {
    setBusy(true);
    setMsg("");
    try {
      await signedPost(`/api/company/${address}/domain`, "verify-domain", "0", { domain });
      await qc.invalidateQueries({ queryKey: key });
      await qc.invalidateQueries({ queryKey: ["pools"] });
      setDomain("");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-8 rounded-2xl border border-ink/10 bg-paper p-5">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">{tx("Company domain", "Şirket alan adı")}</h2>
        {verified && (
          <Badge tone="open">
            {tx("Verified:", "Doğrulandı:")} {verified.domain}
          </Badge>
        )}
      </div>
      <p className="mb-4 text-sm text-ink/60">
        {tx(
          "Prove that this wallet belongs to your company. Experts then see your domain next to every project you post.",
          "Bu cüzdanın şirketine ait olduğunu kanıtla. Uzmanlar açtığın her projenin yanında alan adını görür.",
        )}
      </p>
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-ink/70">
        <li>
          {tx("Add a DNS TXT record on your domain with this value:", "Alan adına şu değerle bir DNS TXT kaydı ekle:")}
          <code className="mt-1 block break-all rounded-lg bg-ink/5 px-2 py-1 font-mono text-xs">{line}</code>
        </li>
        <li>
          {tx("Or serve the same line at", "Ya da aynı satırı şu adreste yayımla:")}{" "}
          <code className="font-mono text-xs">https://&lt;domain&gt;/.well-known/kalibra.txt</code>
        </li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <input
          className="field max-w-xs flex-1"
          placeholder="acme.com"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
        />
        <button className="btn" disabled={busy || !domain.trim()} onClick={verify}>
          {busy ? tx("Checking…", "Kontrol ediliyor…") : tx("Sign and verify", "İmzala ve doğrula")}
        </button>
      </div>
      {msg && <p className="mt-2 text-sm text-flame">{msg}</p>}
    </div>
  );
}
