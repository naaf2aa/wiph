import { NextResponse } from "next/server";
import { deletePage, saveMenu, savePage, SLUG_RE } from "@/lib/admin";
import { adminGuard, bad } from "@/lib/auth/guard";
import { getMenu, getPages } from "@/lib/db";

// 주소가 다른 화면과 겹치면 안 되는 이름들
const RESERVED = ["admin", "api", "archive", "category", "posts", "login", "welcome", "me", "otp", "privacy", "board", "rss", "search", "_next"];

// 페이지 만들기·고치기. 최상단(1단계)이거나 최상단 페이지 아래(2단계)까지만.
export async function POST(req: Request) {
  const g = await adminGuard(); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { id?: string; title?: string; parent?: string; body?: string; isNew?: boolean };
  const id = String(b.id ?? "").trim(), title = String(b.title ?? "").trim();
  if (!SLUG_RE.test(id) || RESERVED.includes(id)) return bad("주소는 영문 소문자, 숫자, 하이픈으로 정하고, 이미 쓰는 이름(admin, posts 등)은 피해 주세요.");
  if (!title || title.length > 40) return bad("제목은 1~40자로 써 주세요.");
  const pages = await getPages();
  const parent = b.parent ? String(b.parent) : undefined;
  if (parent) {
    const top = pages.find((p) => p.id === parent);
    if (!top || top.parent) return bad("2단계까지만 만들 수 있어요. 최상단 페이지를 골라 주세요.");
  }
  const existing = pages.find((p) => p.id === id);
  if (b.isNew && existing) return bad("이미 쓰고 있는 주소예요.");
  if (!b.isNew && !existing) return bad("고칠 페이지를 찾지 못했어요.", 404);
  if (!b.isNew && existing && (existing.parent ?? "") !== (parent ?? "")) return bad("페이지 위치는 만든 뒤 바꿀 수 없어요.");
  const order = existing?.order ?? Math.max(0, ...pages.filter((p) => (p.parent ?? "") === (parent ?? "")).map((p) => p.order)) + 10;
  await savePage({ id, title, parent, order, body: String(b.body ?? "") }, !!b.isNew);
  if (b.isNew && !parent && id !== "start") {
    const menu = await getMenu();
    const at = menu.findIndex((m) => m.key === "archive");
    menu.splice(at < 0 ? menu.length : at, 0, { key: `page-${id}`, show: true, kids: "active" });
    await saveMenu(menu);
  }
  return NextResponse.json({ ok: true, url: parent ? `/${parent}/${id}` : `/${id}` });
}

export async function DELETE(req: Request) {
  const g = await adminGuard(); if (g.err) return g.err;
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  const pages = await getPages();
  const p = pages.find((x) => x.id === id);
  if (!p) return bad("페이지를 찾지 못했어요.", 404);
  if (pages.some((x) => x.parent === p.id)) return bad("아래에 페이지가 있어요. 하위 페이지를 먼저 지워 주세요.");
  await deletePage(p.id);
  if (!p.parent) await saveMenu((await getMenu()).filter((m) => m.key !== `page-${p.id}`));
  return NextResponse.json({ ok: true });
}
