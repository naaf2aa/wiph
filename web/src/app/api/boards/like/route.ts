import { NextResponse } from "next/server";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { bstatus, getBoardPost, toggleLike } from "@/lib/boards";
import { fail } from "@/lib/auth/guard";
import { getT } from "@/i18n/server";

// 추천 켜기·끄기(한 사람 한 번). 내 글에는 추천할 수 없다.
export async function POST(req: Request) {
  const t = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  if (!c) return NextResponse.json({ error: t("apiBoardsLike.logInToLike") }, { status: 401 });
  const { board, no } = (await req.json().catch(() => ({}))) as { board?: string; no?: number };
  const p = await getBoardPost(String(board ?? ""), Number(no));
  if (!p || p.secret || bstatus(p) === "scheduled" || bstatus(p) === "gone") return NextResponse.json({ error: t("apiBoardsLike.thisPostCantBe") }, { status: 404 });
  if (p.sub === c.user.sub) return NextResponse.json({ error: t("apiBoardsLike.youCantLikeYour") }, { status: 400 });
  const liked = await toggleLike(p.board, p.no, c.user.sub);
  return NextResponse.json({ ok: true, liked });
}
