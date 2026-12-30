import { redirect } from "next/navigation";
import { ThemeSwitch } from "@/components/settings/theme-switch";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isSealed } from "@/lib/google/token-store";
import { API_KEY_PROVIDERS, apiKeyStatus } from "@/lib/api-keys";
import { PageHeader } from "@/components/ui/page-header";
import { Avatar } from "@/components/account/avatar";
import { DeleteAccountDialog, SignOutButton } from "@/components/account/account-actions";
import { ConnectionsSection } from "@/components/settings/connections-section";
import { ScheduleSection } from "@/components/settings/schedule-section";
import { McpSection } from "@/components/settings/mcp-section";
import { WebhookSection } from "@/components/settings/webhook-section";
import { EmailSection } from "@/components/settings/email-section";
import { EstimateSection } from "@/components/settings/estimate-section";
import { getEstimateSettings } from "@/lib/estimate/settings";
import { emailStatus } from "@/lib/email/status";
import { instanceOrigin } from "@/lib/instance-origin";
import { mcpStatus } from "@/lib/mcp-settings";
import { getScheduleSettings, scheduleServerInfo } from "@/lib/user-settings";
import { webhookStatus } from "@/lib/webhooks/status";
import type { Metadata } from "next";
import { oidcName } from "@/lib/oidc";

export const metadata: Metadata = { title: "Settings" };

/** Granted scopes from `User.googleTokens`, which keeps them in plain text next to the encrypted tokens. */
function grantedScopes(stored: unknown): string[] {
  const scope =
    stored && typeof stored === "object" && "scope" in stored ? (stored as { scope?: unknown }).scope : null;
  return typeof scope === "string" ? scope.split(/\s+/).filter(Boolean) : [];
}

function hasToken(stored: unknown): boolean {
  if (!stored || typeof stored !== "object") return false;
  const t = stored as { accessToken?: unknown; refreshToken?: unknown };
  return typeof t.refreshToken === "string" || typeof t.accessToken === "string";
}

function SectionHeading({ id, title, description }: { id: string; title: string; description: string }) {
  return (
    <div className="mb-3">
      <h2 id={id} className="text-[15px] leading-5 font-semibold text-text-strong">
        {title}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

// Set by /api/google/callback and the disconnect action.
const GOOGLE_NOTICES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Google is connected. Search Console can sync now." },
  cancelled: { ok: false, text: "Google was not connected: the consent screen was closed or refused." },
  failed: { ok: false, text: "Google could not be connected. Try again." },
  "not-configured": { ok: false, text: "Google is not set up on this server yet (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)." },
  disconnected: { ok: true, text: "Google is disconnected and its tokens were removed." },
  "disconnected-unrevoked": {
    ok: false,
    text: "The Google tokens were removed here, but Google did not confirm the revoke. Remove Parallax at myaccount.google.com/permissions to be sure.",
  },
};

interface Props {
  searchParams: Promise<{ connect?: string | string[]; google?: string | string[] }>;
}

export default async function SettingsPage({ searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { email: true, name: true, image: true, googleTokens: true },
  });
  if (!user) redirect("/login");

  const connected = hasToken(user.googleTokens);
  const [keys, schedule, webhook, email, mcp] = await Promise.all([
    apiKeyStatus(db, session.user.id),
    getScheduleSettings(db, session.user.id),
    webhookStatus(db, session.user.id),
    emailStatus(db, session.user.id),
    mcpStatus(db, session.user.id),
  ]);
  const mcpEndpoint = `${await instanceOrigin()}/mcp`;
  const registrationClosed =
    process.env.DISABLE_REGISTRATION?.trim().toLowerCase() === "true";

  // ?connect=bing opens that row's form, for the "Connect Bing in Settings" links.
  const { connect, google } = await searchParams;
  const googleNotice = typeof google === "string" ? (GOOGLE_NOTICES[google] ?? null) : null;
  const initialOpen = API_KEY_PROVIDERS.find((p) => p === connect) ?? null;

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Your profile, the services Parallax connects to, the schedule, alert delivery, MCP access and your account."
        // Settings are read live on every load.
        slot={{ kind: "as-of", date: new Date() }}
      />

      <div className="space-y-10">
        <section aria-labelledby="profile-heading">
          <SectionHeading
            id="profile-heading"
            title="Profile"
            description={`From your ${oidcName()} account.`}
          />
          <div className="panel flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <Avatar name={user.name} email={user.email} image={user.image} className="size-12 text-[13px]" />
              <dl className="min-w-0">
                <dt className="sr-only">Name</dt>
                <dd className="truncate text-[15px] leading-5 font-medium text-text-strong">
                  {user.name || <span className="font-normal text-muted-foreground">No name in {oidcName()}</span>}
                </dd>
                <dt className="sr-only">Email</dt>
                <dd className="mt-0.5 font-data text-[13px] leading-5 break-all text-muted-foreground">{user.email}</dd>
              </dl>
            </div>
            <SignOutButton />
          </div>
        </section>

        <section id="appearance" aria-labelledby="appearance-heading" className="scroll-mt-6">
          <SectionHeading id="appearance-heading" title="Appearance" description="Light, dark, or the same as your system. Remembered in this browser." />
          <div className="panel p-5">
            <ThemeSwitch />
          </div>
        </section>

        <section id="install-estimate" aria-labelledby="estimate-heading" className="scroll-mt-6">
          <SectionHeading
            id="estimate-heading"
            title="Install estimate"
            description="How Parallax estimates installs a day from a search position: searches a day (from popularity) × tap share at the position × rating factor × install share. A model with wide error; calibrate it with your own app's console data."
          />
          <EstimateSection settings={await getEstimateSettings(db)} />
        </section>

        <section id="connections" aria-labelledby="connections-heading" className="scroll-mt-6">
          <SectionHeading
            id="connections-heading"
            title="Connections"
            description="Each connection is stored once for your account and used by every site."
          />
          {googleNotice && (
            <p role="status" className={`mb-3 text-sm ${googleNotice.ok ? "text-success" : "text-danger"}`}>
              {googleNotice.text}
            </p>
          )}
          <ConnectionsSection
            google={{
              connected,
              scopes: connected ? grantedScopes(user.googleTokens) : [],
              sealed: isSealed(user.googleTokens),
            }}
            initialStatus={keys}
            initialOpen={initialOpen}
          />
        </section>

        <section id="schedule" aria-labelledby="schedule-heading" className="scroll-mt-6">
          <SectionHeading
            id="schedule-heading"
            title="Schedule"
            description="How often your sites are crawled and get a vitals check. GSC and Bing syncs run each day."
          />
          <ScheduleSection initial={{ ...schedule, server: scheduleServerInfo() }} />
        </section>

        <section id="webhook" aria-labelledby="webhook-heading" className="scroll-mt-6">
          <SectionHeading
            id="webhook-heading"
            title="Alert webhook"
            description="Send fired alerts to your own endpoint, such as n8n, Zapier or a script of yours."
          />
          <WebhookSection initial={webhook} />
        </section>

        <section id="email" aria-labelledby="email-heading" className="scroll-mt-6">
          <SectionHeading
            id="email-heading"
            title="Email alerts"
            description="Email fired alerts through the SMTP server this instance is set up with."
          />
          <EmailSection initial={email} />
        </section>

        <section id="mcp" aria-labelledby="mcp-heading" className="scroll-mt-6">
          <SectionHeading
            id="mcp-heading"
            title="MCP"
            description="Read-only access to your sites for AI agents such as Claude Code, with access keys you create here."
          />
          <McpSection initial={mcp} endpoint={mcpEndpoint} />
        </section>

        <section aria-labelledby="danger-heading">
          <SectionHeading id="danger-heading" title="Danger zone" description="This cannot be undone." />
          <div className="panel flex flex-col gap-4 border-danger/30 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-[15px] leading-5 font-medium text-text-strong">Delete account</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Deletes your account, every site and all its data on this instance, and revokes Google
                access.
              </p>
            </div>
            <DeleteAccountDialog email={user.email} registrationClosed={registrationClosed} />
          </div>
        </section>
      </div>
    </div>
  );
}
