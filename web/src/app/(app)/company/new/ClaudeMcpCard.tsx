"use client";

import { useState } from "react";
import { useTx } from "@/lib/i18n";
import { Icon } from "@/components/Icon";

/** Claude drafts projects by connecting to Kalibra's MCP server; the draft opens in this form for review. */
export function ClaudeMcpCard() {
  const tx = useTx();
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? "/api/mcp" : `${window.location.origin}/api/mcp`;

  return (
    <div className="space-y-3 rounded-2xl border border-violet/25 bg-violet/5 p-5">
      <div>
        <h2 className="font-semibold">{tx("Draft tasks with Claude over MCP", "Görevleri Claude ile MCP üzerinden hazırla")}</h2>
        <p className="text-sm text-ink/60">
          {tx(
            "Kalibra is an MCP server. Add it to Claude as a custom connector, describe your project, and Claude drafts the listing, tasks, check tasks, pay style and qualification test. It returns a review link that opens this form filled in. Nothing goes on chain until you fund it.",
            "Kalibra bir MCP sunucusu. Claude'a özel bağlayıcı (custom connector) olarak ekle, projeni anlat; Claude ilanı, görevleri, kontrol görevlerini, ödeme şeklini ve yetkinlik testini hazırlar. Sana bu formu dolu açan bir inceleme linki verir. Sen fonlayana kadar zincire hiçbir şey gitmez.",
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <code className="break-all rounded-lg bg-paper px-3 py-2 font-mono text-xs">{url}</code>
        <button
          className="btn-ghost"
          onClick={() => {
            navigator.clipboard.writeText(url).then(() => setCopied(true));
          }}
        >
          <Icon name={copied ? "check" : "plus"} /> {copied ? tx("Copied", "Kopyalandı") : tx("Copy URL", "Adresi kopyala")}
        </button>
      </div>
      <p className="text-xs text-ink/55">
        {tx(
          "Then ask Claude, for example: \"Draft a Kalibra project: 10 tasks rating Turkish legal answers.\" Five tools: platform overview, list projects, read a project, read an expert's summary, draft a project.",
          "Sonra Claude'a örneğin şunu yaz: \"Kalibra'da bir proje taslağı hazırla: Türkçe hukuk cevaplarını puanlayan 10 görev.\" Beş araç: platform özeti, projeleri listele, proje oku, uzman özetini oku, proje taslağı hazırla.",
        )}
      </p>
    </div>
  );
}
