import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { isMakerSite, listInstalls } from "@/lib/installs";
import { InstallsTable } from "@/components/admin/InstallsTable";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminInstalls.installs") };
}

const nowMs = () => Date.now();

export default async function AdminInstalls() {
  const t = await getT("admin");
  const me = await currentUser();
  if (me?.user.grade !== "admin" || !isMakerSite()) redirect("/admin");
  const rows = await listInstalls();
  const now = nowMs();
  return (
    <>
      <h1>{t("adminInstalls.installs")}</h1>
      <p className="lead">{t("adminInstalls.reportsSentBySites")}</p>
      <InstallsTable rows={rows} now={now} />
    </>
  );
}
