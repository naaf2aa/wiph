import type { Category, MenuItem, Page, Post } from "./types";
import { isArchived } from "./db";
import type { Board } from "./boards";

// 서버에서 메뉴 구조를 만들어 화면(Shell)에 넘긴다. 지금 위치 표시와 "들어갔을 때만" 하위 메뉴 펼침은 화면에서 정한다.
export type NavLink = { href: string; label: string; n?: number; sub?: boolean };
export type NavGroup = { top: NavLink; kids: NavLink[]; kidsMode: "always" | "active"; extraOn?: string[] };

/** 기본 메뉴 이름(사이트 언어 사전에서): latest 최신 글, archive 아카이브, boards 게시판 */
export type NavLabels = { latest: string; archive: string; boards: string };
export function buildNav(menu: MenuItem[], cats: Category[], postsByCat: Record<string, Post[]>, pages: Page[], boards: Board[], boardsLabel: string | undefined, boardGroups: { id: string; label: string }[] = [], latestHref = "/", labels: NavLabels): NavGroup[] {
  const extra = new Set(boardGroups.map((g) => g.id));
  const count = (id: string) => postsByCat[id]?.length ?? 0;
  const groups: NavGroup[] = [];
  for (const m of menu.filter((x) => x.show)) {
    if (m.key === "latest") {
      groups.push({ top: { href: latestHref, label: labels.latest, n: count("latest") }, kids: [], kidsMode: "always" }); // 첫 화면을 블록으로 꾸미면 /latest
    } else if (m.key === "archive") {
      const archived = cats.filter((c) => c.archivedAt).map((c) => `/category/${c.id}`);
      const archivedKids = cats.filter((c) => c.parent && isArchived(cats, c.id)).map((c) => `/category/${c.id}`);
      if (!archived.length && !archivedKids.length) continue; // 보관한 카테고리가 없으면 메뉴에 안 보인다(게시판도 게시판이 있을 때만)
      groups.push({ top: { href: "/archive", label: labels.archive }, kids: [], kidsMode: "always", extraOn: [...archived, ...archivedKids] });
    } else if (m.key.startsWith("cat-")) {
      const id = m.key.slice(4);
      const c = cats.find((x) => x.id === id);
      if (!c || isArchived(cats, id)) continue;
      const kids = cats.filter((x) => x.parent === id && !isArchived(cats, x.id));
      groups.push({
        top: { href: `/category/${id}`, label: c.name, n: count(id) },
        kids: kids.map((k) => ({ href: `/category/${k.id}`, label: k.name, n: count(k.id), sub: true })),
        kidsMode: m.kids ?? "always",
      });
    } else if (m.key === "boards" || m.key.startsWith("boards-")) {
      // 게시판 영역: boards는 기본 묶음(영역이 없거나 사라진 영역의 게시판), boards-<id>는 더 만든 영역
      const gid = m.key === "boards" ? null : m.key.slice(7);
      if (gid && !extra.has(gid)) continue;
      const bs = boards.filter((b) => b.menu && (gid ? b.group === gid : !b.group || !extra.has(b.group)));
      const label = gid ? boardGroups.find((g) => g.id === gid)!.label : boardsLabel || labels.boards;
      if (!bs.length) continue;
      const kids = bs.map((b) => ({ href: `/board/${b.id}`, label: b.name, sub: true }));
      // 묶음 이름을 누르면 첫 게시판으로 간다
      groups.push({ top: { href: `/board/${bs[0].id}#all`, label }, kids, kidsMode: m.kids ?? "active", extraOn: kids.map((k) => k.href) });
    } else if (m.key.startsWith("page-")) {
      const p = pages.find((x) => x.id === m.key.slice(5) && !x.parent);
      if (!p) continue;
      const kids = pages.filter((x) => x.parent === p.id);
      groups.push({
        top: { href: `/${p.id}`, label: p.title },
        kids: kids.map((k) => ({ href: `/${p.id}/${k.id}`, label: k.title, sub: true })),
        kidsMode: m.kids ?? "active",
      });
    }
  }
  return groups;
}
