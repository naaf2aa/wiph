import { NoticesAdmin } from "@/components/admin/NoticesAdmin";
import { allNotices, getBoards } from "@/lib/boards";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminBoards.notices") };
}

export default async function AdminNotices() {
  const t = await getT("admin");
  const [boards, notices] = await Promise.all([getBoards(), allNotices()]);
  const where = (scope: string) => scope === "all" ? t("adminNotices.allBoards") : scope === "home" ? t("adminNotices.topOfLatest") : scope === "feed" ? t("adminNotices.publishToLatest") : boards.find((b) => b.id === scope)?.name ?? scope;
  return (
    <>
      <h1>{t("adminBoards.notices")}</h1>
      <p className="lead">{rich(t("adminNotices.chooseWhereEachNotice"), { b: <b>{t("adminNotices.boardNotices")}</b>, b2: <b>{t("adminNotices.topOfLatest")}</b>, b3: <b>{t("adminNotices.publishToLatest")}</b> })}</p>
      <NoticesAdmin boards={boards.map((b) => ({ id: b.id, name: b.name }))} notices={notices.map((n) => ({ sk: n.sk, scope: n.scope, where: where(n.scope), title: n.title, at: n.at.slice(0, 10).replace(/-/g, ".") }))} />
    </>
  );
}
