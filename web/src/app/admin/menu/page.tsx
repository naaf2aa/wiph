import { MenuAdmin } from "@/components/admin/MenuAdmin";
import { getBoards } from "@/lib/boards";
import { getCategories, getMenu, getPages, getPosts, isArchived } from "@/lib/db";
import { kstDate } from "@/lib/sun";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "메뉴·카테고리" };

export default async function AdminMenu() {
  const [cats, menu, pages, boards, settings] = await Promise.all([getCategories(), getMenu(), getPages(), getBoards(), getSettings()]);
  const rows = await Promise.all(cats.map(async (c) => {
    const posts = (await getPosts(c.id, cats)).filter((p) => p.category === c.id || cats.find((x) => x.id === p.category)?.parent === c.id);
    return {
      id: c.id, name: c.name, parent: c.parent, parentName: c.parent ? cats.find((x) => x.id === c.parent)?.name : undefined,
      count: posts.length, last: posts[0] ? kstDate(posts[0].publishedAt) : undefined, archivedAt: c.archivedAt,
      viaParent: !c.archivedAt && isArchived(cats, c.id),
    };
  }));
  const label = (key: string): [string, string, string[]] => {
    if (key === "latest") return ["최신 글", "기본", []];
    if (key === "archive") return ["아카이브", "기본", []];
    const extra = settings.boardGroups ?? [];
    if (key === "boards") return [settings.boardsLabel || "게시판", "게시판 영역", boards.filter((b) => b.menu && (!b.group || !extra.some((g) => g.id === b.group))).map((b) => b.name)];
    if (key.startsWith("boards-")) { const g = extra.find((x) => x.id === key.slice(7)); return [g?.label ?? "(지운 영역)", "게시판 영역", boards.filter((b) => b.menu && b.group === g?.id).map((b) => b.name)]; }
    if (key.startsWith("cat-")) { const id = key.slice(4); return [cats.find((c) => c.id === id)?.name ?? id, "카테고리", cats.filter((c) => c.parent === id && !c.archivedAt).map((c) => c.name)]; }
    const id = key.slice(5); return [pages.find((p) => p.id === id)?.title ?? id, "페이지", pages.filter((p) => p.parent === id).map((p) => p.title)];
  };
  const menuRows = menu.map((m) => { const [l, k, kids] = label(m.key); return { ...m, label: l, kind: k, kidNames: kids }; });
  return (
    <>
      <h1>메뉴·카테고리</h1>
      <p className="lead">끝난 지 오래된 카테고리는 아카이브로 보내요. 메뉴와 최신 글에서 빠지고 아카이브 메뉴에서만 보여요. 글과 주소는 그대로 남아요. 이름은 칸을 눌러 고치고 다른 곳을 누르면 저장돼요.</p>
      <MenuAdmin cats={rows} menu={menuRows} tops={cats.filter((c) => !c.parent && !c.archivedAt).map((c) => ({ id: c.id, name: c.name }))} />
    </>
  );
}
