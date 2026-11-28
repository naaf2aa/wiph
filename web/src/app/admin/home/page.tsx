import { redirect } from "next/navigation";
import { HomeAdmin } from "@/components/admin/HomeAdmin";
import { currentUser } from "@/lib/auth/session";
import { getBoards } from "@/lib/boards";
import { getCategories, isArchived } from "@/lib/db";
import { BLOCK_TYPES, getHome } from "@/lib/home";
import { getSettings } from "@/lib/settings";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminHome.homeScreen") };
}

export default async function AdminHome() {
  const t = await getT("admin");
  const tp = await getT("public");
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const [home, boards, cats, settings] = await Promise.all([getHome(), getBoards(), getCategories(), getSettings()]);
  return (
    <>
      <h1>{t("adminHome.homeScreen")}</h1>
      <p className="lead">{t("adminHome.chooseWhetherTheHome")}</p>
      <HomeAdmin
        init={home}
        types={BLOCK_TYPES.map((b) => ({ value: b, label: tp(`home.block.${b}`) }))}
        boards={boards.map((b) => ({ value: b.id, label: b.name }))}
        cats={[{ value: "", label: t("adminHome.full") }, ...cats.filter((c) => !isArchived(cats, c.id)).map((c) => ({ value: c.id, label: `${c.parent ? `${cats.find((x) => x.id === c.parent)?.name} / ` : ""}${c.name}` }))]}
        areas={[{ value: "", label: settings.boardsLabel || t("adminBoards.boards") }, ...(settings.boardGroups ?? []).map((g) => ({ value: g.id, label: g.label }))]}
        siteType={settings.siteType ?? "blog"}
      />
    </>
  );
}
