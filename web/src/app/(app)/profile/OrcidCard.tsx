"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useSignedPost } from "@/lib/api";
import type { OrcidLink } from "@/lib/market";
import { Badge } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { DEMO } from "@/lib/demo";
import { DEMO_VERIFY_TEXT, DemoVerifyButton } from "@/components/DemoVerify";

/** The ORCID iD mark: a green circle with "iD". */
export function OrcidMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <circle cx="16" cy="16" r="16" fill="#A6CE39" />
      <text x="16" y="21.5" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff" fontFamily="Arial, sans-serif">
        iD
      </text>
    </svg>
  );
}

/** Connect, show or disconnect the expert's ORCID iD. Mirrors the GitHub card. */
export function OrcidCard({
  address,
  link,
  pending,
  available,
  next,
}: {
  address: string;
  link: OrcidLink | null;
  pending: OrcidLink | null;
  available: boolean;
  next: string | null;
}) {
  const params = useSearchParams();
  const qc = useQueryClient();
  const signedPost = useSignedPost();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const error = params.get("orcid_error");
  // A freshly verified iD that differs from the attached one is shown until it is saved.
  const shown = pending && pending.orcid !== link?.orcid ? pending : link;
  const back = next ? `/profile?next=${encodeURIComponent(next)}` : "/profile";
  const connectHref = `/api/orcid/start?next=${encodeURIComponent(back)}`;

  async function disconnect() {
    setBusy(true);
    setMsg("");
    try {
      await signedPost("/api/orcid/unlink", "unlink-orcid", "0", {});
      await qc.invalidateQueries({ queryKey: ["profile", address.toLowerCase()] });
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border border-ink/10 bg-paper p-5">
      <OrcidMark className="h-12 w-12 shrink-0" />
      {shown ? (
        <>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <a href={shown.profileUrl} target="_blank" rel="noreferrer" className="font-semibold hover:underline">
                {shown.name ?? shown.orcid}
              </a>
              <Badge tone="open">
                <Icon name="check" className="h-3 w-3" /> ORCID verified
              </Badge>
              {shown.simulated && <Badge tone="warn">Simulated (demo)</Badge>}
              {shown === pending && <Badge tone="warn">Save your profile to attach it</Badge>}
            </div>
            <div className="mt-0.5 font-mono text-xs text-ink/55">
              {shown.profileUrl.replace("https://", "")}
              {shown.works !== null && <span className="font-sans"> · {shown.works} public works</span>}
            </div>
          </div>
          {shown === link ? (
            <button className="btn-ghost" disabled={busy} onClick={disconnect}>
              {busy ? "Working…" : "Disconnect"}
            </button>
          ) : (
            <a className="btn-ghost" href={connectHref}>
              Use another iD
            </a>
          )}
        </>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <div className="font-semibold">Verify your ORCID iD</div>
            <div className="mt-0.5 text-xs text-ink/55">
              {available
                ? "For researchers: companies see your verified ORCID iD and your count of public works. We read only your public record and keep no token."
                : DEMO
                  ? DEMO_VERIFY_TEXT
                  : "ORCID verification is not switched on for this deployment yet."}
            </div>
          </div>
          {available ? (
            <a className="btn" href={connectHref}>
              Connect ORCID
            </a>
          ) : DEMO ? (
            <DemoVerifyButton kind="orcid" address={address} />
          ) : (
            <button className="btn" disabled>
              Connect ORCID
            </button>
          )}
        </>
      )}
      {(msg || error) && <p className={`w-full text-sm ${error ? "text-flame" : "text-ink/60"}`}>{error ? `ORCID: ${error}` : msg}</p>}
    </div>
  );
}
