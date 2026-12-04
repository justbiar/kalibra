import { NextResponse, type NextRequest } from "next/server";
import { HttpError } from "@/server/chain";
import { finishGithubLink } from "@/server/github";

/** GitHub sends the browser here after consent. Always redirects back to the site. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const back = (path: string, params: Record<string, string>) => {
    const url = new URL(path, req.nextUrl.origin);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    return NextResponse.redirect(url, 303);
  };
  if (q.get("error")) return back("/profile", { github_error: q.get("error_description") || "GitHub sign-in was cancelled" });
  try {
    const { next } = await finishGithubLink(q.get("code") ?? "", q.get("state") ?? "", req.nextUrl.origin);
    return back(next, { github: "linked" });
  } catch (e) {
    const message = e instanceof HttpError ? e.message : "GitHub verification failed, try again";
    if (!(e instanceof HttpError)) console.error(e);
    return back("/profile", { github_error: message });
  }
}
