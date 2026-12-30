import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, redirect } = vi.hoisted(() => ({
  auth: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
}));

vi.mock("@/lib/auth", () => ({ auth, signIn: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("next/navigation", () => ({ redirect }));

const { default: LoginPage } = await import("./page");

async function render(searchParams: Record<string, string> = {}) {
  return renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve(searchParams) }));
}

describe("login page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.mockResolvedValue(null);
  });

  it("offers the provider OIDC_NAME names", async () => {
    process.env.OIDC_NAME = "Keycloak";
    expect(await render()).toContain("Continue with Keycloak");
    delete process.env.OIDC_NAME;
    expect(await render()).toContain("Continue with single sign-on");
  });

  it("explains a refused account", async () => {
    expect(await render({ error: "AccessDenied" })).toContain("may not use Parallax");
  });

  it("sends a signed-in user on", async () => {
    auth.mockResolvedValue({ user: { id: "u1" } });
    await expect(render()).rejects.toThrow("REDIRECT /sites");
  });
});
