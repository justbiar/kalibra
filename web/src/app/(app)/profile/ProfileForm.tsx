"use client";

import { useState } from "react";
import { useTx } from "@/lib/i18n";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { useSignedPost } from "@/lib/api";
import {
  useGithubLink,
  useOrcidLink,
  usePendingGithub,
  usePendingOrcid,
  useProfile,
  type GithubLink,
  type OrcidLink,
  type Profile,
} from "@/lib/market";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { ConnectButton } from "@/components/ConnectButton";
import { Icon } from "@/components/Icon";
import { OrcidCard, OrcidMark } from "./OrcidCard";
import { DEMO } from "@/lib/demo";
import { DEMO_VERIFY_TEXT, DEMO_VERIFY_TEXT_TR, DemoVerifyButton } from "@/components/DemoVerify";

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
  const github = useGithubLink(address);
  const pending = usePendingGithub();
  const orcid = useOrcidLink(address);
  const orcidPending = usePendingOrcid();
  const tx = useTx();

  if (!address) {
    return (
      <>
        <PageHeader title={tx("Expert profile", "Uzman profili")} />
        <Empty title={tx("Connect your wallet", "Cüzdanını bağla")} action={<ConnectButton />}>
          {tx("Your profile is stored against your wallet address and reused for every project you apply to.", "Profilin cüzdan adresine bağlı saklanır ve başvurduğun her projede yeniden kullanılır.")}
        </Empty>
      </>
    );
  }
  if (profile.isLoading) return <p className="text-sm text-ink/55">{tx("Loading profile…", "Profil yükleniyor…")}</p>;
  // Remount the form when the stored profile arrives so its fields start from it.
  return (
    <Form
      key={profile.data?.updatedAt ?? "new"}
      address={address}
      initial={profile.data ?? null}
      link={github.data?.link ?? null}
      pending={pending.data ?? null}
      githubAvailable={github.data?.available ?? false}
      orcid={orcid.data?.link ?? null}
      orcidPending={orcidPending.data ?? null}
      orcidAvailable={orcid.data?.available ?? false}
    />
  );
}

function Form({
  address,
  initial,
  link,
  pending,
  githubAvailable,
  orcid,
  orcidPending,
  orcidAvailable,
}: {
  address: string;
  initial: Profile | null;
  link: GithubLink | null;
  pending: GithubLink | null;
  githubAvailable: boolean;
  orcid: OrcidLink | null;
  orcidPending: OrcidLink | null;
  orcidAvailable: boolean;
}) {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const qc = useQueryClient();
  const signedPost = useSignedPost();
  const [name, setName] = useState(initial?.name ?? "");
  const [headline, setHeadline] = useState(initial?.headline ?? "");
  const [skills, setSkills] = useState<string[]>(initial?.expertise ?? []);
  const [custom, setCustom] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const tx = useTx();

  const toggle = (s: string) => setSkills((xs) => (xs.includes(s) ? xs.filter((x) => x !== s) : xs.length < 8 ? [...xs, s] : xs));
  const valid = name.trim() && headline.trim() && skills.length > 0;

  async function save() {
    setSaving(true);
    setMsg(tx("Sign the profile in your wallet. Signing is free and sends no transaction.", "Profili cüzdanında imzala. İmza ücretsizdir, işlem göndermez."));
    try {
      await signedPost(`/api/experts/${address}/profile`, "save-profile", "0", {
        name: name.trim(),
        headline: headline.trim(),
        expertise: skills,
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["profile", address.toLowerCase()] }),
        qc.invalidateQueries({ queryKey: ["github-pending"] }),
        qc.invalidateQueries({ queryKey: ["orcid-pending"] }),
      ]);
      if (next?.startsWith("/")) router.push(next);
      else setMsg(tx("Profile saved.", "Profil kaydedildi."));
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        title={initial ? tx("Your expert profile", "Uzman profilin") : tx("Create your expert profile", "Uzman profilini oluştur")}
        sub={tx("Companies see this when you join their project. You fill it in once and reuse it everywhere.", "Projelerine katıldığında şirketler bunu görür. Bir kez doldurursun, her yerde kullanılır.")}
      />
      <GithubCard address={address} link={link} pending={pending} available={githubAvailable} next={next} />
      <OrcidCard address={address} link={orcid} pending={orcidPending} available={orcidAvailable} next={next} />
      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-6 rounded-2xl border border-ink/10 bg-paper p-6">
          <Field label={tx("Full name", "Ad soyad")}>
            <input className="field" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Ayşe Demir" />
          </Field>
          <Field label={tx("Headline", "Unvan")}>
            <input
              className="field"
              value={headline}
              maxLength={140}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder={tx("Smart contract auditor, 5 years of Solidity", "Akıllı kontrat denetçisi, 5 yıl Solidity")}
            />
          </Field>
          <div className="space-y-2">
            <div className="text-sm font-medium">{tx("Areas of expertise", "Uzmanlık alanları")}</div>
            <p className="text-xs text-ink/55">{tx("Pick up to 8.", "En fazla 8 tane seç.")}</p>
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
              <input className="field !py-1.5 text-sm" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={tx("Add another skill", "Başka bir beceri ekle")} />
              <button className="btn-ghost !py-1.5" type="submit">
                {tx("Add", "Ekle")}
              </button>
            </form>
          </div>
          <div className="flex flex-wrap items-center gap-4 border-t border-ink/10 pt-5">
            <button className="btn" disabled={!valid || saving} onClick={save}>
              {saving
                ? tx("Saving…", "Kaydediliyor…")
                : pending && orcidPending
                  ? tx("Save and attach GitHub and ORCID", "Kaydet, GitHub ve ORCID'i ekle")
                  : pending
                    ? tx("Save and attach GitHub", "Kaydet ve GitHub'ı ekle")
                    : orcidPending
                      ? tx("Save and attach ORCID", "Kaydet ve ORCID'i ekle")
                      : next
                        ? tx("Save and continue", "Kaydet ve devam et")
                        : tx("Save profile", "Profili kaydet")}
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
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-semibold">{name || tx("Your name", "Adın")}</span>
                  {(link || pending) && <GithubMark className="h-3.5 w-3.5 shrink-0 text-mint" />}
                  {(orcid || orcidPending) && <OrcidMark className="h-3.5 w-3.5 shrink-0" />}
                </div>
                <div className="truncate font-mono text-xs text-ink/50">
                  {address.slice(0, 6)}…{address.slice(-4)}
                </div>
              </div>
            </div>
            <p className="text-sm text-ink/70">{headline || tx("Your headline", "Unvanın")}</p>
            <div className="mt-3 flex flex-wrap gap-1">
              {skills.map((s) => (
                <span key={s} className="rounded-full bg-ink/6 px-2 py-0.5 text-xs">
                  {s}
                </span>
              ))}
            </div>
          </div>
          <p className="px-1 text-xs leading-relaxed text-ink/50">
            {link || pending || orcid || orcidPending
              ? `${tx("Verified", "Doğrulandı")}: ${[
                  (link ?? pending) && `GitHub @${(link ?? pending)!.login}`,
                  (orcid ?? orcidPending) && `ORCID ${(orcid ?? orcidPending)!.orcid}`,
                ]
                  .filter(Boolean)
                  .join(", ")}. ${tx("Name, headline and skills are still your own claims; quality is enforced by your stake and hidden check tasks.", "Ad, unvan ve beceriler yine senin beyanın; kaliteyi stake'in ve gizli kontrol görevleri sağlar.")}`
              : tx(
                  "Kalibra does not verify these claims unless you connect GitHub or ORCID. Quality is enforced by your stake and hidden check tasks, not by the profile.",
                  "GitHub ya da ORCID bağlamazsan Kalibra bu beyanları doğrulamaz. Kaliteyi profil değil, stake'in ve gizli kontrol görevleri sağlar.",
                )}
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

function GithubMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={className} fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.5 7.5 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

function GithubCard({
  address,
  link,
  pending,
  available,
  next,
}: {
  address: string;
  link: GithubLink | null;
  pending: GithubLink | null;
  available: boolean;
  next: string | null;
}) {
  const params = useSearchParams();
  const qc = useQueryClient();
  const signedPost = useSignedPost();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const error = params.get("github_error");
  const tx = useTx();
  // A freshly verified account that differs from the attached one is shown until it is saved.
  const shown = pending && pending.id !== link?.id ? pending : link;
  const back = next ? `/profile?next=${encodeURIComponent(next)}` : "/profile";
  const connectHref = `/api/github/start?next=${encodeURIComponent(back)}`;

  async function disconnect() {
    setBusy(true);
    setMsg("");
    try {
      await signedPost("/api/github/unlink", "unlink-github", "0", {});
      await qc.invalidateQueries({ queryKey: ["profile", address.toLowerCase()] });
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border border-ink/10 bg-paper p-5">
      {shown ? (
        <>
          {shown.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shown.avatarUrl} alt="" className="h-12 w-12 rounded-full" />
          ) : (
            <span className="grid h-12 w-12 place-items-center rounded-full bg-ink text-white">
              <GithubMark className="h-6 w-6" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <a href={shown.profileUrl} target="_blank" rel="noreferrer" className="font-semibold hover:underline">
                @{shown.login}
              </a>
              <Badge tone="open">
                <Icon name="check" className="h-3 w-3" /> {tx("GitHub verified", "GitHub doğrulandı")}
              </Badge>
              {shown.simulated && <Badge tone="warn">{tx("Simulated (demo)", "Simüle (demo)")}</Badge>}
              {shown === pending && <Badge tone="warn">{tx("Save your profile to attach it", "Eklemek için profilini kaydet")}</Badge>}
            </div>
            <div className="mt-0.5 text-xs text-ink/55">
              {shown.simulated
                ? tx("Demo stand-in: no GitHub sign-in happened.", "Demo yerine geçen hesap: GitHub girişi yapılmadı.")
                : tx(
                    `On GitHub since ${new Date(shown.accountCreatedAt).getFullYear()} · ${shown.publicRepos} public repos · ${shown.followers} followers`,
                    `${new Date(shown.accountCreatedAt).getFullYear()}'den beri GitHub'da · ${shown.publicRepos} açık repo · ${shown.followers} takipçi`,
                  )}
            </div>
          </div>
          {shown === link ? (
            <button className="btn-ghost" disabled={busy} onClick={disconnect}>
              {busy ? tx("Working…", "İşleniyor…") : tx("Disconnect", "Bağlantıyı kes")}
            </button>
          ) : (
            <a className="btn-ghost" href={connectHref}>
              {tx("Use another account", "Başka hesap kullan")}
            </a>
          )}
        </>
      ) : (
        <>
          <span className="grid h-12 w-12 place-items-center rounded-full bg-ink text-white">
            <GithubMark className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{tx("Verify your GitHub account", "GitHub hesabını doğrula")}</div>
            <div className="mt-0.5 text-xs text-ink/55">
              {available
                ? tx(
                    "Companies see a verified badge with your account age and public work. We read only your public profile and keep no token.",
                    "Şirketler hesap yaşın ve açık çalışmalarınla doğrulanmış rozetini görür. Sadece açık profilini okuruz, token saklamayız.",
                  )
                : DEMO
                  ? tx(DEMO_VERIFY_TEXT, DEMO_VERIFY_TEXT_TR)
                  : tx("GitHub verification is not switched on for this deployment yet.", "GitHub doğrulaması bu sitede henüz açık değil.")}
            </div>
          </div>
          {available ? (
            <a className="btn" href={connectHref}>
              <GithubMark className="h-4 w-4" />
              {tx("Connect GitHub", "GitHub bağla")}
            </a>
          ) : DEMO ? (
            <DemoVerifyButton kind="github" address={address} />
          ) : (
            <button className="btn" disabled>
              <GithubMark className="h-4 w-4" />
              {tx("Connect GitHub", "GitHub bağla")}
            </button>
          )}
        </>
      )}
      {(msg || error) && <p className={`w-full text-sm ${error ? "text-flame" : "text-ink/60"}`}>{error ? `GitHub: ${error}` : msg}</p>}
    </div>
  );
}
