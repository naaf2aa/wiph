import { redirect } from "next/navigation";
import { SetupWizard } from "@/components/admin/SetupWizard";
import { currentUser } from "@/lib/auth/session";
import { needsSetup, PRESETS } from "@/lib/setup";
import { getSite } from "@/lib/brand";

export const metadata = { title: "처음 설정" };

export default async function AdminSetup() {
  if (!(await needsSetup())) redirect("/admin");
  const c = await currentUser();
  if (c?.user.grade !== "admin") return <p className="lead">처음 설정은 관리자만 할 수 있어요.</p>;
  const sv = await getSite();
  return <SetupWizard presets={PRESETS} defaults={{ name: sv.name, operator: sv.operator, contact: sv.contact }} />;
}
