import { NextResponse } from "next/server";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { bstatus, getBoardPost, toggleLike } from "@/lib/boards";

// 추천 켜기·끄기(한 사람 한 번). 내 글에는 추천할 수 없다.
export async function POST(req: Request) {
  if (!(await sameOrigin())) return NextResponse.json({ error: "잘못된 요청이에요." }, { status: 403 });
  const c = await currentUser();
  if (!c) return NextResponse.json({ error: "로그인한 뒤에 추천할 수 있어요." }, { status: 401 });
  const { board, no } = (await req.json().catch(() => ({}))) as { board?: string; no?: number };
  const p = await getBoardPost(String(board ?? ""), Number(no));
  if (!p || p.secret || bstatus(p) === "scheduled" || bstatus(p) === "gone") return NextResponse.json({ error: "추천할 수 없는 글이에요." }, { status: 404 });
  if (p.sub === c.user.sub) return NextResponse.json({ error: "내 글에는 추천할 수 없어요." }, { status: 400 });
  const liked = await toggleLike(p.board, p.no, c.user.sub);
  return NextResponse.json({ ok: true, liked });
}
