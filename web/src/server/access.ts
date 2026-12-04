import "server-only";
import type { Address } from "viem";
import type { Access } from "@/lib/access";
import { getGithubLink } from "./github";
import { getOrcidLink } from "./orcid";

/** Null when the wallet may work on a project with this access rule, otherwise the reason it may not. */
export async function accessError(access: Access, account: Address): Promise<string | null> {
  if (access === "github" && !(await getGithubLink(account))) return "This project needs a verified GitHub account. Link it on your profile first.";
  if (access === "orcid" && !(await getOrcidLink(account))) return "This project needs a verified ORCID iD. Link it on your profile first.";
  return null;
}
