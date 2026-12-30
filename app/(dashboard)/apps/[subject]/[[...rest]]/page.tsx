import { redirect } from "next/navigation";
import type { OldAppsProps } from "@/lib/routes/old-apps";

// Old links (under /apps) lead to the project's App Store screens.
export default async function OldAppsPage({ params, searchParams }: OldAppsProps) {
  const { subject, rest = [] } = await params;
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) if (typeof v === "string") query.set(k, v);
  const path = [`/p/${encodeURIComponent(subject)}/app-store`, ...rest.map(encodeURIComponent)].join("/");
  redirect(query.size ? `${path}?${query}` : path);
}
