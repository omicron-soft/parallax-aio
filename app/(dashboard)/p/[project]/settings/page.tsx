import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProject } from "@/lib/projects";
import { Page } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { ProjectForm } from "@/components/projects/project-form";
import { updateProjectAction } from "@/app/(dashboard)/p/actions";
import { formValues, offeredCountries } from "@/lib/project-form-values";

type Props = { params: Promise<{ project: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = await getProject(db, (await params).project);
  return { title: project ? `Settings · ${project.name}` : "Settings" };
}

export default async function ProjectSettingsPage({ params }: Props) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");
  const project = await getProject(db, (await params).project);
  if (!project) redirect("/projects");
  const sites = await db.site.findMany({ where: { userId }, select: { id: true, domain: true }, orderBy: { domain: "asc" } });
  return (
    <Page
      width="narrow"
      header={{
        title: `Settings · ${project.name}`,
        description: "Channels, stores, countries and sites of this project. The collectors read them at their next run, within 10 minutes.",
        slot: { kind: "as-of", date: new Date() },
      }}
    >
      <Card>
        <ProjectForm action={updateProjectAction} values={formValues(project)} sites={sites} countryNames={offeredCountries()} submitLabel="Save" />
      </Card>
    </Page>
  );
}
