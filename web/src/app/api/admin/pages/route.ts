import { NextResponse } from "next/server";
import { deletePage, saveMenu, savePage, SLUG_RE } from "@/lib/admin";
import { adminGuard, bad } from "@/lib/auth/guard";
import { getMenu, getPages } from "@/lib/db";
import { getT } from "@/i18n/server";

// 주소가 다른 화면과 겹치면 안 되는 이름들
const RESERVED = ["admin", "api", "archive", "category", "posts", "login", "welcome", "me", "otp", "privacy", "board", "rss", "search", "_next"];

// 페이지 만들기·고치기. 최상단(1단계)이거나 최상단 페이지 아래(2단계)까지만.
export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard(); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { id?: string; title?: string; parent?: string; body?: string; isNew?: boolean };
  const id = String(b.id ?? "").trim(), title = String(b.title ?? "").trim();
  if (!SLUG_RE.test(id) || RESERVED.includes(id)) return bad(t("apiAdminPages.useLowercaseLettersNumbers"));
  if (!title || title.length > 40) return bad(t("apiAdminPages.use140Characters"));
  const pages = await getPages();
  const parent = b.parent ? String(b.parent) : undefined;
  if (parent) {
    const top = pages.find((p) => p.id === parent);
    if (!top || top.parent) return bad(t("apiAdminPages.onlyTwoLevelsAre"));
  }
  const existing = pages.find((p) => p.id === id);
  if (b.isNew && existing) return bad(t("apiAdminPages.thatAddressIsAlready"));
  if (!b.isNew && !existing) return bad(t("apiAdminPages.couldntFindThePage"), 404);
  if (!b.isNew && existing && (existing.parent ?? "") !== (parent ?? "")) return bad(t("apiAdminPages.aPagesPositionCant"));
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
  const t = await getT("admin");
  const g = await adminGuard(); if (g.err) return g.err;
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  const pages = await getPages();
  const p = pages.find((x) => x.id === id);
  if (!p) return bad(t("apiAdminPages.couldntFindThePage2"), 404);
  if (pages.some((x) => x.parent === p.id)) return bad(t("apiAdminPages.itHasSubpagesDelete"));
  await deletePage(p.id);
  if (!p.parent) await saveMenu((await getMenu()).filter((m) => m.key !== `page-${p.id}`));
  return NextResponse.json({ ok: true });
}
