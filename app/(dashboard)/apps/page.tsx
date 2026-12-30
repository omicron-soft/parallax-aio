import { redirect } from "next/navigation";

// The App Store screens moved under each project.
export default function AppsPage() {
  redirect("/projects");
}
