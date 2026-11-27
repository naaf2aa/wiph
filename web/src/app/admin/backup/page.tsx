import { BackupAdmin } from "@/components/admin/BackupAdmin";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "백업" };

export default async function AdminBackup() {
  const s = await getSettings();
  return <BackupAdmin telemetry={s.telemetry} updateCheck={s.updateCheck !== false} />;
}
