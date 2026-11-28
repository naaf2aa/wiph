import { NextResponse } from "next/server";
import { createCategory, deleteCategory, saveMenu, SLUG_RE, setCategoryFields } from "@/lib/admin";
import { adminGuard, bad } from "@/lib/auth/guard";
import { getCategories, getMenu } from "@/lib/db";
import { ym } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

type Body = { action?: "create" | "rename" | "archive" | "unarchive" | "delete"; id?: string; name?: string; parent?: string; view?: "gallery" | "list"; ex?: string };

const thisMonth = async () => ym(await getZone()).replace("-", ".");

// 카테고리 만들기·이름 바꾸기·아카이브로 보내기·되돌리기·지우기(빈 카테고리만). 주소(id)는 만든 뒤 바꾸지 않는다.
export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard(); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as Body;
  const cats = await getCategories();
  const id = String(b.id ?? "").trim();
  if (b.action === "create") {
    const name = String(b.name ?? "").trim();
    if (!name || name.length > 20) return bad(t("apiAdminBoards.use120Characters"));
    if (!SLUG_RE.test(id)) return bad(t("apiAdminBoards.addressesAre264"));
    const parent = b.parent ? String(b.parent) : undefined;
    if (parent && !cats.some((c) => c.id === parent && !c.parent)) return bad(t("apiAdminCategories.couldntFindTheParent"));
    const siblings = cats.filter((c) => (c.parent ?? "") === (parent ?? ""));
    const base = parent ? cats.find((c) => c.id === parent)!.order : 0;
    const order = parent ? Math.max(base, ...siblings.map((c) => c.order)) + 1 : Math.max(0, ...cats.filter((c) => !c.parent).map((c) => c.order)) + 10;
    const ok = await createCategory({ id, name, parent, order, view: b.view === "list" ? "list" : "gallery" });
    if (!ok) return bad(t("apiAdminCategories.thatAddressAlreadyExists"));
    if (!parent) {
      const menu = await getMenu();
      const at = menu.findIndex((m) => m.key === "archive");
      menu.splice(at < 0 ? menu.length : at, 0, { key: `cat-${id}`, show: true, kids: "always" });
      await saveMenu(menu);
    }
    return NextResponse.json({ ok: true });
  }
  const c = cats.find((x) => x.id === id);
  if (!c) return bad(t("apiAdminAccess.couldntFindTheCategory"), 404);
  if (b.action === "rename") {
    const name = String(b.name ?? "").trim();
    if (!name || name.length > 20) return bad(t("apiAdminBoards.use120Characters"));
    await setCategoryFields(id, { name });
  } else if (b.action === "archive") {
    await setCategoryFields(id, { archivedAt: await thisMonth(), ...(b.ex ? { ex: String(b.ex).slice(0, 120) } : {}) });
  } else if (b.action === "delete") {
    if (cats.some((x) => x.parent === id)) return bad(t("apiAdminCategories.itHasSubcategoriesDelete"));
    if ((await deleteCategory(id)) === "has-posts") return bad(t("apiAdminCategories.postsRemainMoveThem"));
    const menu = await getMenu();
    if (menu.some((m) => m.key === `cat-${id}`)) await saveMenu(menu.filter((m) => m.key !== `cat-${id}`));
  } else if (b.action === "unarchive") {
    await setCategoryFields(id, {}, ["archivedAt"]);
  } else return bad(t("apiAdminAiManage.unknownAction"));
  return NextResponse.json({ ok: true });
}
