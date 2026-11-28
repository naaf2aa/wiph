import { NextResponse } from "next/server";
import { saveMenu } from "@/lib/admin";
import { adminGuard, bad } from "@/lib/auth/guard";
import type { MenuItem } from "@/lib/types";
import { getT } from "@/i18n/server";

// 메뉴 순서·보이기·하위 메뉴 펼침 방식 저장
export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard(); if (g.err) return g.err;
  const { items } = (await req.json().catch(() => ({}))) as { items?: MenuItem[] };
  if (!Array.isArray(items) || !items.length || items.length > 30) return bad(t("apiAdminMenu.invalidMenuItem"));
  const clean = items.map((m) => ({ key: String(m.key).slice(0, 80), show: !!m.show, ...(m.kids === "active" || m.kids === "always" ? { kids: m.kids } : {}) }));
  if (!clean.every((m) => /^(latest|archive|boards|boards-[a-z0-9]+|cat-[a-z0-9-]+|page-[a-z0-9-]+)$/.test(m.key))) return bad(t("apiAdminMenu.invalidMenuItem"));
  await saveMenu(clean);
  return NextResponse.json({ ok: true });
}
