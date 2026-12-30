import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { appUrl, exchangeCode, readState, STATE_COOKIE, storeConnectedTokens } from "@/lib/google/connect";

function back(path: string, result: string): NextResponse {
  const url = appUrl(path);
  url.searchParams.set("google", result);
  const response = NextResponse.redirect(url);
  response.cookies.delete({ name: STATE_COOKIE, path: "/api/google" });
  return response;
}

export async function GET(request: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.redirect(appUrl("/login"));

  const params = request.nextUrl.searchParams;
  const checked = readState(request.cookies.get(STATE_COOKIE)?.value, params.get("state"), userId);
  if (!checked) return back("/settings", "failed");
  if (params.get("error") || !params.get("code")) return back(checked.returnTo, "cancelled");

  try {
    const tokens = await exchangeCode(params.get("code")!);
    await storeConnectedTokens(db, userId, tokens);
  } catch (error) {
    console.error("Connecting Google failed:", error instanceof Error ? error.message : error);
    return back(checked.returnTo, "failed");
  }
  return back(checked.returnTo, "connected");
}
