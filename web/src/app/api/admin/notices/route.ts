import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { allNotices, createNotice, deleteNotice, getBoards, MAX_NOTICES, updateNotice } from "@/lib/boards";
import { renderMarkdown } from "@/lib/markdown";
import { bumpContent } from "@/lib/content-cache";
import { getT } from "@/i18n/server";

// 공지 쓰기: 전체(모든 게시판), 게시판 하나, 최신 글 맨 위 고정(home), 최신 글에 발행(feed).
// 게시판 목록에는 전체+게시판 공지 합쳐 최대 5개. 최신 글 고정은 가장 최근 하나만 보인다.
export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard(); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { scope?: string; title?: string; body?: string };
  const title = String(b.title ?? "").trim(), body = String(b.body ?? "");
  if (!title || title.length > 80) return bad(t("apiAdminNotices.use180Characters"));
  const boards = await getBoards();
  const scope = String(b.scope ?? "all");
  if (!["all", "home", "feed"].includes(scope) && !boards.some((x) => x.id === scope)) return bad(t("apiAdminAccess.couldntFindTheBoard"));
  if (body.length > 20000) return bad(t("apiAdminNotices.contentCanBeUp"));
  if (scope === "home" || scope === "feed") {
    await createNotice({ scope, title, body, html: await renderMarkdown(body), sub: g.c!.user.sub });
    await bumpContent();
    return NextResponse.json({ ok: true });
  }
  const notices = await allNotices();
  const countFor = (id: string) => notices.filter((n) => n.scope === "all" || n.scope === id).length;
  const targets = scope === "all" ? boards.map((x) => x.id) : [scope];
  const full = targets.find((id) => countFor(id) >= MAX_NOTICES);
  if (full) return bad(t("apiAdminNotices.theListAlreadyHas", { v: boards.find((x) => x.id === full)?.name ?? full, MAX_NOTICES }));
  await createNotice({ scope, title, body, html: await renderMarkdown(body), sub: g.c!.user.sub });
  return NextResponse.json({ ok: true });
}

// 공지 고치기(제목·내용). 범위(전체·게시판)는 바꾸지 않는다.
export async function PATCH(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard(); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { sk?: string; title?: string; body?: string };
  const title = String(b.title ?? "").trim(), body = String(b.body ?? "");
  if (!b.sk) return bad(t("apiAdminNotices.couldntFindTheNotice"), 404);
  if (!title || title.length > 80) return bad(t("apiAdminNotices.use180Characters"));
  if (body.length > 20000) return bad(t("apiAdminNotices.contentCanBeUp"));
  try { await updateNotice(String(b.sk), { title, body, html: await renderMarkdown(body) }); } catch { return bad(t("apiAdminNotices.couldntFindTheNotice"), 404); }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard(); if (g.err) return g.err;
  const { sk } = (await req.json().catch(() => ({}))) as { sk?: string };
  if (!sk) return bad(t("apiAdminNotices.couldntFindTheNotice"), 404);
  await deleteNotice(sk);
  return NextResponse.json({ ok: true });
}
