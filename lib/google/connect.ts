import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { sealGoogleTokens } from "./token-store";

/**
 * Connecting Google for Search Console, separate from signing in. The signed-in
 * user is sent to Google's consent screen and comes back to
 * /api/google/callback, where the code is exchanged and the tokens are stored
 * on that user. A signed, short-lived state cookie ties the two requests to the
 * same browser and user.
 */

export const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
export const STATE_COOKIE = "parallax-google-state";
const STATE_MAX_AGE_SECONDS = 600;
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function baseUrl(): string {
  const url = process.env.NEXTAUTH_URL ?? process.env.AUTH_URL;
  if (!url) throw new Error("NEXTAUTH_URL is not set");
  return url.replace(/\/+$/, "");
}

/**
 * An absolute URL on the public address. Never built from request.url: behind
 * the proxy Next.js sees its own listening address (localhost:3020).
 */
export function appUrl(path: string): URL {
  return new URL(path, `${baseUrl()}/`);
}

export function callbackUrl(): string {
  return `${baseUrl()}/api/google/callback`;
}

/** Only same-site paths: never an absolute URL, never "//host". */
export function safeReturnTo(value: string | null | undefined): string {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/settings";
}

function sign(payload: string): string {
  const secret = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is not set");
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createState(userId: string, returnTo: string, now = Date.now()): { state: string; cookie: string } {
  const nonce = randomBytes(16).toString("base64url");
  const body = Buffer.from(JSON.stringify({ u: userId, r: returnTo, n: nonce, t: now })).toString("base64url");
  const cookie = `${body}.${sign(body)}`;
  return { state: nonce, cookie };
}

export function readState(
  cookie: string | undefined,
  state: string | null,
  userId: string,
  now = Date.now()
): { returnTo: string } | null {
  if (!cookie || !state) return null;
  const [body, mac] = cookie.split(".");
  if (!body || !mac) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString()) as { u: string; r: string; n: string; t: number };
    if (data.u !== userId || data.n !== state || now - data.t > STATE_MAX_AGE_SECONDS * 1000) return null;
    return { returnTo: safeReturnTo(data.r) };
  } catch {
    return null;
  }
}

export const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/api/google",
  maxAge: STATE_MAX_AGE_SECONDS,
};

export function consentUrl(state: string): string {
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: callbackUrl(),
    response_type: "code",
    scope: `openid email ${GSC_SCOPE}`,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  }).toString();
  return url.toString();
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  error?: string;
};

export async function exchangeCode(code: string, fetchImpl: typeof fetch = fetch): Promise<TokenResponse> {
  const response = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: callbackUrl(),
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await response.json()) as TokenResponse;
  if (!response.ok || !body.access_token) throw new Error(body.error ?? `Google answered ${response.status}`);
  return body;
}

export async function storeConnectedTokens(
  db: Pick<PrismaClient, "user">,
  userId: string,
  tokens: TokenResponse,
  now = Date.now()
): Promise<void> {
  await db.user.update({
    where: { id: userId },
    data: {
      googleTokens: sealGoogleTokens({
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: tokens.expires_in ? now + tokens.expires_in * 1000 : undefined,
        tokenType: tokens.token_type,
        scope: tokens.scope,
      }),
    },
  });
}
