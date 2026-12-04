import { NextResponse, type NextRequest } from "next/server";
import { HttpError } from "@/server/chain";
import { finishOrcidLink, ORCID_STATE_COOKIE as STATE_COOKIE, ORCID_TICKET_COOKIE as TICKET_COOKIE, ORCID_TICKET_TTL_S as TICKET_TTL_S } from "@/server/orcid";

/** ORCID sends the browser here after consent. Always redirects back to the site. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const back = (path: string, params: Record<string, string>) => {
    const url = new URL(path, req.nextUrl.origin);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = NextResponse.redirect(url, 303);
    res.cookies.delete({ name: STATE_COOKIE, path: "/api/orcid" });
    return res;
  };
  if (q.get("error")) return back("/profile", { orcid_error: q.get("error_description") || "ORCID sign-in was cancelled" });
  try {
    const { next, ticket } = await finishOrcidLink(q.get("code") ?? "", q.get("state") ?? "", req.cookies.get(STATE_COOKIE)?.value, req.nextUrl.origin);
    const res = back(next, { orcid: "verified" });
    // Held until the wallet signs its next profile save, which attaches the iD.
    res.cookies.set(TICKET_COOKIE, ticket, {
      httpOnly: true,
      secure: req.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/api",
      maxAge: TICKET_TTL_S,
    });
    return res;
  } catch (e) {
    const message = e instanceof HttpError ? e.message : "ORCID verification failed, try again";
    if (!(e instanceof HttpError)) console.error(e);
    return back("/profile", { orcid_error: message });
  }
}
