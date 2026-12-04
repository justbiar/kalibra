"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSignedPost } from "@/lib/api";

/** Demo site only: links a simulated GitHub account or ORCID iD to the demo wallet in one click. */
export function DemoVerifyButton({ kind, address }: { kind: "github" | "orcid"; address: string }) {
  const qc = useQueryClient();
  const signedPost = useSignedPost();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <span className="flex flex-col items-end gap-1">
      <button
        className="btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr("");
          try {
            await signedPost("/api/demo/verify", "demo-verify", "0", { kind });
            await qc.invalidateQueries({ queryKey: ["profile", address.toLowerCase()] });
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Linking…" : `Verify ${kind === "github" ? "GitHub" : "ORCID"} (demo)`}
      </button>
      {err && <span className="text-xs text-flame">{err}</span>}
    </span>
  );
}

export const DEMO_VERIFY_TEXT = "Demo site: one click links a simulated account, marked as simulated, so you can try projects that require it.";
