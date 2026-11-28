import { MenuAdmin } from "@/components/admin/MenuAdmin";
import { getBoards } from "@/lib/boards";
import { getCategories, getMenu, getPages, getPosts, isArchived } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { fmtYmd } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminMenu.menuCategories") };
}

export default async function AdminMenu() {
  const t = await getT("admin");
  const z = await getZone();
  const [cats, menu, pages, boards, settings] = await Promise.all([getCategories(), getMenu(), getPages(), getBoards(), getSettings()]);
  const rows = await Promise.all(cats.map(async (c) => {
    const posts = (await getPosts(c.id, cats)).filter((p) => p.category === c.id || cats.find((x) => x.id === p.category)?.parent === c.id);
    return {
      id: c.id, name: c.name, parent: c.parent, parentName: c.parent ? cats.find((x) => x.id === c.parent)?.name : undefined,
      count: posts.length, last: posts[0] ? fmtYmd(posts[0].publishedAt, z) : undefined, archivedAt: c.archivedAt,
      viaParent: !c.archivedAt && isArchived(cats, c.id),
    };
  }));
  const label = (key: string): [string, string, string[]] => {
    if (key === "latest") return [t("adminMenu.latest"), t("adminMenu.default"), []];
    if (key === "archive") return [t("adminMenu.archive"), t("adminMenu.default"), []];
    const extra = settings.boardGroups ?? [];
    if (key === "boards") return [settings.boardsLabel || t("adminBoards.boards"), t("adminMenu.boardArea"), boards.filter((b) => b.menu && (!b.group || !extra.some((g) => g.id === b.group))).map((b) => b.name)];
    if (key.startsWith("boards-")) { const g = extra.find((x) => x.id === key.slice(7)); return [g?.label ?? t("adminMenu.deletedArea"), t("adminMenu.boardArea"), boards.filter((b) => b.menu && b.group === g?.id).map((b) => b.name)]; }
    if (key.startsWith("cat-")) { const id = key.slice(4); return [cats.find((c) => c.id === id)?.name ?? id, t("adminMenu.category"), cats.filter((c) => c.parent === id && !c.archivedAt).map((c) => c.name)]; }
    const id = key.slice(5); return [pages.find((p) => p.id === id)?.title ?? id, t("adminMenu.page"), pages.filter((p) => p.parent === id).map((p) => p.title)];
  };
  const menuRows = menu.map((m) => { const [l, k, kids] = label(m.key); return { ...m, label: l, kind: k, kidNames: kids }; });
  return (
    <>
      <h1>{t("adminMenu.menuCategories")}</h1>
      <p className="lead">{t("adminMenu.sendLongFinishedCategories")}</p>
      <MenuAdmin cats={rows} menu={menuRows} tops={cats.filter((c) => !c.parent && !c.archivedAt).map((c) => ({ id: c.id, name: c.name }))} />
    </>
  );
}
