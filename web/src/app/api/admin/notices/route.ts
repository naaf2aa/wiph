import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { allNotices, createNotice, deleteNotice, getBoards, MAX_NOTICES, updateNotice } from "@/lib/boards";
import { renderMarkdown } from "@/lib/markdown";
import { bumpContent } from "@/lib/content-cache";

// 공지 쓰기: 전체(모든 게시판), 게시판 하나, 최신 글 맨 위 고정(home), 최신 글에 발행(feed).
// 게시판 목록에는 전체+게시판 공지 합쳐 최대 5개. 최신 글 고정은 가장 최근 하나만 보인다.
export async function POST(req: Request) {
  const g = await adminGuard(); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { scope?: string; title?: string; body?: string };
  const title = String(b.title ?? "").trim(), body = String(b.body ?? "");
  if (!title || title.length > 80) return bad("제목은 1~80자로 써 주세요.");
  const boards = await getBoards();
  const scope = String(b.scope ?? "all");
  if (!["all", "home", "feed"].includes(scope) && !boards.some((x) => x.id === scope)) return bad("게시판을 찾지 못했어요.");
  if (body.length > 20000) return bad("내용은 2만 자까지 쓸 수 있어요.");
  if (scope === "home" || scope === "feed") {
    await createNotice({ scope, title, body, html: await renderMarkdown(body), sub: g.c!.user.sub });
    await bumpContent();
    return NextResponse.json({ ok: true });
  }
  const notices = await allNotices();
  const countFor = (id: string) => notices.filter((n) => n.scope === "all" || n.scope === id).length;
  const targets = scope === "all" ? boards.map((x) => x.id) : [scope];
  const full = targets.find((id) => countFor(id) >= MAX_NOTICES);
  if (full) return bad(`${boards.find((x) => x.id === full)?.name ?? full} 목록의 공지가 이미 ${MAX_NOTICES}개예요. 공지 하나를 내린 뒤 다시 써 주세요.`);
  await createNotice({ scope, title, body, html: await renderMarkdown(body), sub: g.c!.user.sub });
  return NextResponse.json({ ok: true });
}

// 공지 고치기(제목·내용). 범위(전체·게시판)는 바꾸지 않는다.
export async function PATCH(req: Request) {
  const g = await adminGuard(); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { sk?: string; title?: string; body?: string };
  const title = String(b.title ?? "").trim(), body = String(b.body ?? "");
  if (!b.sk) return bad("공지를 찾지 못했어요.", 404);
  if (!title || title.length > 80) return bad("제목은 1~80자로 써 주세요.");
  if (body.length > 20000) return bad("내용은 2만 자까지 쓸 수 있어요.");
  try { await updateNotice(String(b.sk), { title, body, html: await renderMarkdown(body) }); } catch { return bad("공지를 찾지 못했어요.", 404); }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const g = await adminGuard(); if (g.err) return g.err;
  const { sk } = (await req.json().catch(() => ({}))) as { sk?: string };
  if (!sk) return bad("공지를 찾지 못했어요.", 404);
  await deleteNotice(sk);
  return NextResponse.json({ ok: true });
}
