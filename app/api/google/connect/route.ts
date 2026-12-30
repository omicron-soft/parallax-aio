import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { appUrl, consentUrl, createState, googleConfigured, safeReturnTo, STATE_COOKIE, STATE_COOKIE_OPTIONS } from "@/lib/google/connect";

export async function GET(request: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.redirect(appUrl("/login"));
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get("returnTo"));
  if (!googleConfigured()) {
    return NextResponse.redirect(appUrl(`${returnTo}${returnTo.includes("?") ? "&" : "?"}google=not-configured`));
  }
  const { state, cookie } = createState(userId, returnTo);
  const response = NextResponse.redirect(consentUrl(state));
  response.cookies.set(STATE_COOKIE, cookie, STATE_COOKIE_OPTIONS);
  return response;
}
