import { ReportsAdmin } from "@/components/admin/PeopleAdmin";
import { openReports } from "@/lib/admin-people";
import { ModerationForm } from "@/components/admin/ModerationForm";
import { getMod } from "@/lib/moderation";
import { currentUser } from "@/lib/auth/session";
import { fmtMdhm } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminReports.reportsFilters") };
}

export default async function AdminReports() {
  const t = await getT("admin");
  const z = await getZone();
  const [mod, me] = await Promise.all([getMod(), currentUser()]);
  const rows = (await openReports()).map((r) => {
    return { ...r, at: fmtMdhm(r.at, z) };
  });
  return (
    <>
      <h1>{t("adminReports.reports")}</h1>
      <p className="lead">{t("adminReports.onlyUnhandledReportsAre")}</p>
      <section className="admin-box">
      <h2>{t("adminReports.reportsToHandle")} {rows.length ? <small className="hint num">{t("adminReports.text", { n: rows.length })}</small> : null}</h2>
      <ReportsAdmin rows={rows} />
      </section>
      {me?.user.grade === "admin" && <>
        <section className="admin-box">
        <h2>{t("adminReports.automaticFilters")}</h2>
        <p className="lead">{t("adminReports.blocksBannedWordsLinks")}</p>
        <ModerationForm init={mod} />
        </section>
      </>}
    </>
  );
}
