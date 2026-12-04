import { NextResponse, type NextRequest } from "next/server";
import { HttpError } from "@/server/chain";
import { STATE_COOKIE, STATE_TTL_S, startGithubLink } from "@/server/github";

/** "Connect GitHub" is a plain link here: no wallet signature, the state is pinned to this browser. */
export async function GET(req: NextRequest) {
  try {
    const { url, state } = await startGithubLink(req.nextUrl.searchParams.get("next"), req.nextUrl.origin);
    const res = NextResponse.redirect(url, 303);
    res.cookies.set(STATE_COOKIE, state, {
      httpOnly: true,
      secure: req.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/api/github",
      maxAge: STATE_TTL_S,
    });
    return res;
  } catch (e) {
    const message = e instanceof HttpError ? e.message : "Could not start GitHub sign-in";
    return NextResponse.redirect(new URL(`/profile?github_error=${encodeURIComponent(message)}`, req.nextUrl.origin), 303);
  }
}
