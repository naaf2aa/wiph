import { NextResponse } from "next/server";
import { createCategory, deleteCategory, saveMenu, SLUG_RE, setCategoryFields } from "@/lib/admin";
import { adminGuard, bad } from "@/lib/auth/guard";
import { getCategories, getMenu } from "@/lib/db";

type Body = { action?: "create" | "rename" | "archive" | "unarchive" | "delete"; id?: string; name?: string; parent?: string; view?: "gallery" | "list"; ex?: string };

const kstMonth = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7).replace("-", ".");

// 카테고리 만들기·이름 바꾸기·아카이브로 보내기·되돌리기·지우기(빈 카테고리만). 주소(id)는 만든 뒤 바꾸지 않는다.
export async function POST(req: Request) {
  const g = await adminGuard(); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as Body;
  const cats = await getCategories();
  const id = String(b.id ?? "").trim();
  if (b.action === "create") {
    const name = String(b.name ?? "").trim();
    if (!name || name.length > 20) return bad("이름은 1~20자로 써 주세요.");
    if (!SLUG_RE.test(id)) return bad("주소는 영문 소문자, 숫자, 하이픈으로 2~64자예요.");
    const parent = b.parent ? String(b.parent) : undefined;
    if (parent && !cats.some((c) => c.id === parent && !c.parent)) return bad("상위 카테고리를 찾지 못했어요.");
    const siblings = cats.filter((c) => (c.parent ?? "") === (parent ?? ""));
    const base = parent ? cats.find((c) => c.id === parent)!.order : 0;
    const order = parent ? Math.max(base, ...siblings.map((c) => c.order)) + 1 : Math.max(0, ...cats.filter((c) => !c.parent).map((c) => c.order)) + 10;
    const ok = await createCategory({ id, name, parent, order, view: b.view === "list" ? "list" : "gallery" });
    if (!ok) return bad("이미 있는 주소예요. 다른 주소를 써 주세요.");
    if (!parent) {
      const menu = await getMenu();
      const at = menu.findIndex((m) => m.key === "archive");
      menu.splice(at < 0 ? menu.length : at, 0, { key: `cat-${id}`, show: true, kids: "always" });
      await saveMenu(menu);
    }
    return NextResponse.json({ ok: true });
  }
  const c = cats.find((x) => x.id === id);
  if (!c) return bad("카테고리를 찾지 못했어요.", 404);
  if (b.action === "rename") {
    const name = String(b.name ?? "").trim();
    if (!name || name.length > 20) return bad("이름은 1~20자로 써 주세요.");
    await setCategoryFields(id, { name });
  } else if (b.action === "archive") {
    await setCategoryFields(id, { archivedAt: kstMonth(), ...(b.ex ? { ex: String(b.ex).slice(0, 120) } : {}) });
  } else if (b.action === "delete") {
    if (cats.some((x) => x.parent === id)) return bad("하위 카테고리가 있어요. 하위 카테고리를 먼저 지워 주세요.");
    if ((await deleteCategory(id)) === "has-posts") return bad("글이 남아 있어요. 글을 다른 카테고리로 옮기거나 지운 뒤에 지울 수 있어요. 임시저장·예약 글도 포함해요.");
    const menu = await getMenu();
    if (menu.some((m) => m.key === `cat-${id}`)) await saveMenu(menu.filter((m) => m.key !== `cat-${id}`));
  } else if (b.action === "unarchive") {
    await setCategoryFields(id, {}, ["archivedAt"]);
  } else return bad("할 일을 알 수 없어요.");
  return NextResponse.json({ ok: true });
}
