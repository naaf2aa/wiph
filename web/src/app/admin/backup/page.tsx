import { BackupAdmin } from "@/components/admin/BackupAdmin";
import { getSettings } from "@/lib/settings";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminBackup.backup") };
}

export default async function AdminBackup() {
  const s = await getSettings();
  return <BackupAdmin telemetry={s.telemetry} updateCheck={s.updateCheck !== false} />;
}
