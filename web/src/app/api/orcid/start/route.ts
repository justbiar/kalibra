import { NextResponse, type NextRequest } from "next/server";
import { HttpError } from "@/server/chain";
import { ORCID_STATE_COOKIE as STATE_COOKIE, ORCID_STATE_TTL_S as STATE_TTL_S, startOrcidLink } from "@/server/orcid";

/** "Connect ORCID" is a plain link here: no wallet signature, the state is pinned to this browser. */
export async function GET(req: NextRequest) {
  try {
    const { url, state } = await startOrcidLink(req.nextUrl.searchParams.get("next"), req.nextUrl.origin);
    const res = NextResponse.redirect(url, 303);
    res.cookies.set(STATE_COOKIE, state, {
      httpOnly: true,
      secure: req.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/api/orcid",
      maxAge: STATE_TTL_S,
    });
    return res;
  } catch (e) {
    const message = e instanceof HttpError ? e.message : "Could not start ORCID sign-in";
    return NextResponse.redirect(new URL(`/profile?orcid_error=${encodeURIComponent(message)}`, req.nextUrl.origin), 303);
  }
}
