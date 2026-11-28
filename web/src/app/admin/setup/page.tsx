import { redirect } from "next/navigation";
import { SetupWizard } from "@/components/admin/SetupWizard";
import { currentUser } from "@/lib/auth/session";
import { needsSetup, presets } from "@/lib/setup";
import { getSite } from "@/lib/brand";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminSetup.initialSetup") };
}

export default async function AdminSetup() {
  const t = await getT("admin");
  if (!(await needsSetup())) redirect("/admin");
  const c = await currentUser();
  if (c?.user.grade !== "admin") return <p className="lead">{t("adminSetup.onlyAdminsCanRun")}</p>;
  const sv = await getSite();
  return <SetupWizard presets={presets(t)} defaults={{ name: sv.name, operator: sv.operator, contact: sv.contact }} />;
}
