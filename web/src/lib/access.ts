// Who may work on a project. Chosen by the company when it posts the project and stored with the
// listing (off chain). The API enforces it when answers are submitted; the contract does not know it,
// so the apply panel also keeps the stake button closed until the requirement is met.

export type Access = "open" | "github" | "orcid";

export const ACCESS: Record<Access, { label: string; short: string; text: string }> = {
  open: { label: "Open to everyone", short: "Open", text: "Anyone with a wallet and a profile can join." },
  github: { label: "Verified GitHub account", short: "GitHub required", text: "Experts must link a GitHub account through OAuth first." },
  orcid: { label: "Verified ORCID iD", short: "ORCID required", text: "Experts must link an ORCID iD first (for researchers)." },
};

export const isAccess = (v: unknown): v is Access => v === "open" || v === "github" || v === "orcid";

/** Listings made before access rules existed are open. */
export const accessOf = (listing: { access?: Access } | null | undefined): Access => listing?.access ?? "open";
