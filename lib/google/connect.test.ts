import { describe, expect, it, vi } from "vitest";
import { consentUrl, createState, readState, safeReturnTo, storeConnectedTokens } from "./connect";

process.env.NEXTAUTH_SECRET = "a".repeat(64);
process.env.NEXTAUTH_URL = "https://parallax.example/";
process.env.GOOGLE_CLIENT_ID = "client";
process.env.GOOGLE_CLIENT_SECRET = "secret";
process.env.ENCRYPTION_KEY ??= "";

describe("Google connection state", () => {
  it("accepts its own state for the same user and returns the path", () => {
    const { state, cookie } = createState("u1", "/sites/x", 1000);
    expect(readState(cookie, state, "u1", 2000)).toEqual({ returnTo: "/sites/x" });
  });

  it("refuses another user, another state, a forged cookie and an old one", () => {
    const { state, cookie } = createState("u1", "/sites", 1000);
    expect(readState(cookie, state, "u2", 2000)).toBeNull();
    expect(readState(cookie, "other", "u1", 2000)).toBeNull();
    expect(readState(cookie.replace(/.$/, (c) => (c === "A" ? "B" : "A")), state, "u1", 2000)).toBeNull();
    expect(readState(cookie, state, "u1", 1000 + 11 * 60_000)).toBeNull();
    expect(readState(undefined, state, "u1", 2000)).toBeNull();
  });

  it("returns only to paths on this site", () => {
    expect(safeReturnTo("/sites")).toBe("/sites");
    expect(safeReturnTo("//evil.example")).toBe("/settings");
    expect(safeReturnTo("/\\evil.example")).toBe("/settings");
    expect(safeReturnTo("https://evil.example")).toBe("/settings");
    expect(safeReturnTo(null)).toBe("/settings");
  });

  it("asks Google for offline, read-only Search Console access", () => {
    const url = new URL(consentUrl("s1"));
    expect(url.searchParams.get("redirect_uri")).toBe("https://parallax.example/api/google/callback");
    expect(url.searchParams.get("scope")).toContain("webmasters.readonly");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("state")).toBe("s1");
  });

  it("stores the tokens sealed on the signed-in user", async () => {
    const update = vi.fn(async () => ({}));
    await storeConnectedTokens({ user: { update } } as never, "u1",
      { access_token: "at", refresh_token: "rt", expires_in: 3600, scope: "s" }, 0);
    const call = (update.mock.calls[0] as unknown as [{ where: unknown; data: { googleTokens: Record<string, unknown> } }])[0];
    expect(call.where).toEqual({ id: "u1" });
    expect(call.data.googleTokens.expiresAt).toBe(3_600_000);
    expect(String(call.data.googleTokens.accessToken)).toMatch(/^enc:v1:/);
    expect(String(call.data.googleTokens.refreshToken)).not.toContain("rt");
  });
});

describe("appUrl", () => {
  it("builds redirects on the public address, whatever the request saw", async () => {
    const { appUrl } = await import("./connect");
    expect(appUrl("/settings?google=connected").toString()).toBe("https://parallax.example/settings?google=connected");
  });
});
