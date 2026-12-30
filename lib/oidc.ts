import type { OIDCConfig } from "next-auth/providers";

/**
 * Sign-in through any OpenID Connect provider (Pocket ID, Keycloak, Authentik,
 * Authelia, Zitadel and the like). OIDC_ISSUER, OIDC_CLIENT_ID and
 * OIDC_CLIENT_SECRET configure it; OIDC_NAME is the provider's name on the
 * sign-in button; OIDC_ALLOWED_GROUP, when set, admits only members of that
 * group (the `groups` claim). OIDC_ID, default "oidc", names the provider in
 * the callback URL (/api/auth/callback/<id>) and in stored accounts: set it to
 * keep an existing client's redirect URL and accounts.
 */

type Env = Record<string, string | undefined>;

type OidcProfile = {
  sub: string;
  email?: string;
  name?: string;
  preferred_username?: string;
  picture?: string;
  groups?: unknown;
};

/** The provider's id: the callback URL's last segment and Account.provider. */
export function oidcId(env: Env = process.env): string {
  return env.OIDC_ID?.trim() || "oidc";
}

const isBuild =
  process.env.NEXT_PHASE === "phase-production-build" || process.env.SKIP_ENV_VALIDATION === "1";

/** The provider's name as people know it, for the sign-in button and the profile. */
export function oidcName(env: Env = process.env): string {
  return env.OIDC_NAME?.trim() || "single sign-on";
}

export function oidcProvider(env: Env = process.env): OIDCConfig<OidcProfile> {
  const issuer = env.OIDC_ISSUER;
  const clientId = env.OIDC_CLIENT_ID;
  const clientSecret = env.OIDC_CLIENT_SECRET;
  if (!isBuild && (!issuer || !clientId || !clientSecret)) {
    throw new Error("Missing sign-in settings: OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET");
  }
  return {
    id: oidcId(env),
    name: oidcName(env),
    type: "oidc",
    issuer,
    clientId,
    clientSecret,
    checks: ["pkce", "state"],
    authorization: { params: { scope: env.OIDC_SCOPE?.trim() || "openid profile email groups" } },
    profile(profile) {
      return {
        id: profile.sub,
        email: profile.email ?? `${profile.sub}@oidc.invalid`,
        name: profile.name ?? profile.preferred_username ?? null,
        image: profile.picture ?? null,
      };
    },
  };
}

export function isAllowedProfile(profile: unknown, group = process.env.OIDC_ALLOWED_GROUP?.trim()): boolean {
  if (!group) return true;
  const groups = (profile as OidcProfile | null | undefined)?.groups;
  return Array.isArray(groups) && groups.includes(group);
}
