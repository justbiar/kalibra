"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { useSignedPost } from "@/lib/api";
import { useProfile, type Profile } from "@/lib/market";
import { Empty, PageHeader } from "@/components/ui";
import { ConnectButton } from "@/components/ConnectButton";
import { Icon } from "@/components/Icon";

const SKILLS = [
  "Solidity",
  "Smart contract security",
  "TypeScript",
  "Python",
  "Rust",
  "Machine learning",
  "Data science",
  "Finance",
  "Law",
  "Medicine",
  "Turkish",
  "English",
  "Technical writing",
  "Math",
];

export function ProfileForm() {
  const { address } = useConnection();
  const profile = useProfile(address);

  if (!address) {
    return (
      <>
        <PageHeader title="Expert profile" />
        <Empty title="Connect your wallet" action={<ConnectButton />}>
          Your profile is stored against your wallet address and reused for every project you apply to.
        </Empty>
      </>
    );
  }
  if (profile.isLoading) return <p className="text-sm text-ink/55">Loading profile…</p>;
  // Remount the form when the stored profile arrives so its fields start from it.
  return <Form key={profile.data?.updatedAt ?? "new"} address={address} initial={profile.data ?? null} />;
}

function Form({ address, initial }: { address: string; initial: Profile | null }) {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const qc = useQueryClient();
  const signedPost = useSignedPost();
  const [name, setName] = useState(initial?.name ?? "");
  const [headline, setHeadline] = useState(initial?.headline ?? "");
  const [github, setGithub] = useState(initial?.github ?? "");
  const [skills, setSkills] = useState<string[]>(initial?.expertise ?? []);
  const [custom, setCustom] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);

  const toggle = (s: string) => setSkills((xs) => (xs.includes(s) ? xs.filter((x) => x !== s) : xs.length < 8 ? [...xs, s] : xs));
  const valid = name.trim() && headline.trim() && skills.length > 0;

  async function save() {
    setSaving(true);
    setMsg("Sign the profile in your wallet. Signing is free and sends no transaction.");
    try {
      await signedPost(`/api/experts/${address}/profile`, "save-profile", "0", {
        name: name.trim(),
        headline: headline.trim(),
        expertise: skills,
        github: github.trim(),
      });
      await qc.invalidateQueries({ queryKey: ["profile", address.toLowerCase()] });
      if (next?.startsWith("/")) router.push(next);
      else setMsg("Profile saved.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        title={initial ? "Your expert profile" : "Create your expert profile"}
        sub="Companies see this when you join their project. You fill it in once and reuse it everywhere."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-6 rounded-2xl border border-ink/10 bg-paper p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name">
              <input className="field" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Ayşe Demir" />
            </Field>
            <Field label="GitHub username (optional, self-reported)">
              <input className="field" value={github} maxLength={39} onChange={(e) => setGithub(e.target.value)} placeholder="octocat" />
            </Field>
          </div>
          <Field label="Headline">
            <input
              className="field"
              value={headline}
              maxLength={140}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Smart contract auditor, 5 years of Solidity"
            />
          </Field>
          <div className="space-y-2">
            <div className="text-sm font-medium">Areas of expertise</div>
            <p className="text-xs text-ink/55">Pick up to 8.</p>
            <div className="flex flex-wrap gap-2">
              {[...new Set([...SKILLS, ...skills])].map((s) => (
                <button
                  key={s}
                  onClick={() => toggle(s)}
                  className={`rounded-full border px-3 py-1 text-sm transition ${
                    skills.includes(s) ? "border-flame bg-flame text-white" : "border-ink/15 hover:border-ink/40"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <form
              className="flex gap-2 pt-1"
              onSubmit={(e) => {
                e.preventDefault();
                const v = custom.trim().slice(0, 40);
                if (v && !skills.includes(v)) toggle(v);
                setCustom("");
              }}
            >
              <input className="field !py-1.5 text-sm" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Add another skill" />
              <button className="btn-ghost !py-1.5" type="submit">
                Add
              </button>
            </form>
          </div>
          <div className="flex flex-wrap items-center gap-4 border-t border-ink/10 pt-5">
            <button className="btn" disabled={!valid || saving} onClick={save}>
              {saving ? "Saving…" : next ? "Save and continue" : "Save profile"}
              {next && <Icon name="arrowRight" />}
            </button>
            {msg && <span className="text-sm text-ink/60">{msg}</span>}
          </div>
        </div>

        <aside className="space-y-3">
          <div className="rounded-2xl border border-ink/10 bg-paper p-5">
            <div className="mb-3 flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-flame text-lg font-semibold text-white">
                {(name.trim() || "?").slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <div className="truncate font-semibold">{name || "Your name"}</div>
                <div className="truncate font-mono text-xs text-ink/50">
                  {address.slice(0, 6)}…{address.slice(-4)}
                </div>
              </div>
            </div>
            <p className="text-sm text-ink/70">{headline || "Your headline"}</p>
            <div className="mt-3 flex flex-wrap gap-1">
              {skills.map((s) => (
                <span key={s} className="rounded-full bg-ink/6 px-2 py-0.5 text-xs">
                  {s}
                </span>
              ))}
            </div>
          </div>
          <p className="px-1 text-xs leading-relaxed text-ink/50">
            Kalibra does not verify these claims. Quality is enforced by your stake and hidden check tasks, not by the profile.
          </p>
        </aside>
      </div>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}
