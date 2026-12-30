import { redirect } from "next/navigation";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ country?: string }> };

// Keywords is one list for the project now, for both stores.
export default async function OldKeywords({ params, searchParams }: Props) {
  const { project } = await params;
  const { country } = await searchParams;
  redirect(`/p/${project}/keywords?${new URLSearchParams({ ...(country ? { country } : {}), store: "app-store" })}`);
}
