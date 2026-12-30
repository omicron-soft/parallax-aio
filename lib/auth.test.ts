import { describe, expect, it, vi } from "vitest";

const { config } = vi.hoisted(() => ({
  config: { current: null as null | { providers: { id: string }[]; callbacks: { signIn: (m: unknown) => boolean } } },
}));

vi.mock("next-auth", () => ({
  default: (c: typeof config.current) => {
    config.current = c;
    return { handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() };
  },
}));
vi.mock("@auth/prisma-adapter", () => ({ PrismaAdapter: () => ({}) }));
vi.mock("./db", () => ({ db: {} }));

process.env.SKIP_ENV_VALIDATION = "1";
process.env.OIDC_ALLOWED_GROUP = "marketing";
await import("./auth");

describe("auth", () => {
  it("signs in with the OpenID Connect provider only", () => {
    expect(config.current!.providers.map((p) => p.id)).toEqual(["oidc"]);
  });

  it("admits only the allowed group", () => {
    const signIn = config.current!.callbacks.signIn;
    expect(signIn({ profile: { sub: "1", groups: ["marketing"] } })).toBe(true);
    expect(signIn({ profile: { sub: "1", groups: ["guests"] } })).toBe(false);
    expect(signIn({ profile: { sub: "1" } })).toBe(false);
  });
});

describe("session", () => {
  it("sends the browser only the user's id, name, email and picture", async () => {
    const session = (config.current as unknown as { callbacks: { session: (m: unknown) => Promise<unknown> } }).callbacks.session;
    const out = await session({
      session: { expires: "2027-01-01", sessionToken: "secret", userId: "u1", user: { googleTokens: { accessToken: "x" } } },
      user: { id: "u1", name: "Ada", email: "a@b.c", image: null, googleTokens: { accessToken: "x" } },
    });
    expect(out).toEqual({ expires: "2027-01-01", user: { id: "u1", name: "Ada", email: "a@b.c", image: null } });
  });
});

describe("oidc settings", () => {
  it("names the provider and its id from the environment, with defaults", async () => {
    const { oidcId, oidcName } = await import("./oidc");
    expect([oidcId({}), oidcName({})]).toEqual(["oidc", "single sign-on"]);
    expect([oidcId({ OIDC_ID: "corp-sso" }), oidcName({ OIDC_NAME: "Keycloak" })]).toEqual(["corp-sso", "Keycloak"]);
  });
});
