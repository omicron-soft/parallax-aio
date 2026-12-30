import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { projectsReady } from "@/lib/projects";
import { Page } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { ProjectForm } from "@/components/projects/project-form";
import { createProjectAction } from "@/app/(dashboard)/p/actions";
import { formValues, offeredCountries } from "@/lib/project-form-values";

export const metadata: Metadata = { title: "New project" };

export default async function NewProjectPage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");
  if (!(await projectsReady(db))) redirect("/projects");
  const sites = await db.site.findMany({ where: { userId }, select: { id: true, domain: true }, orderBy: { domain: "asc" } });
  return (
    <Page width="narrow" header={{ title: "New project", description: "A product, with its websites, its apps, or both.", slot: { kind: "as-of", date: null } }}>
      <Card>
        <ProjectForm action={createProjectAction} values={formValues(null)} sites={sites} countryNames={offeredCountries()} submitLabel="Create project" />
      </Card>
    </Page>
  );
}
