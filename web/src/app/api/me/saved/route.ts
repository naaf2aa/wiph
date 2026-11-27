import { NextResponse } from "next/server";
import { bad } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { getBoard } from "@/lib/boards";
import { resolveTarget } from "@/lib/comment-target";
import { allows } from "@/lib/access";
import { addSaved, KEY_RE, listSaved, MAX_SAVED, removeSaved } from "@/lib/saved";

// 읽기 목록에 넣기·빼기. 제목과 주소는 서버가 글을 찾아 적는다(비밀글·공개 전 글은 넣을 수 없다).
export async function POST(req: Request) {
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const c = await currentUser();
  if (!c) return bad("로그인하면 읽기 목록을 쓸 수 있어요.", 401);
  const b = (await req.json().catch(() => ({}))) as { key?: string; on?: boolean };
  const key = String(b.key ?? "");
  if (!KEY_RE.test(key)) return bad("글을 찾지 못했어요.", 404);
  if (!b.on) { await removeSaved(c.user.sub, key); return NextResponse.json({ ok: true, on: false }); }
  const [kind, a, n] = key.split(":");
  const t = await resolveTarget(kind === "post" ? { type: "post", slug: a } : { type: "bpost", board: a, no: Number(n) }, true);
  if (!t || !allows(c.user.grade, t.rules.read)) return bad("읽기 목록에 넣을 수 없는 글이에요.", 404);
  if ((await listSaved(c.user.sub)).length >= MAX_SAVED) return bad(`읽기 목록은 ${MAX_SAVED}개까지예요. 다 읽은 글을 빼 주세요.`);
  const where = kind === "post" ? "블로그" : ((await getBoard(a))?.name ?? "게시판");
  await addSaved(c.user.sub, { key, title: t.title, href: t.href, where });
  return NextResponse.json({ ok: true, on: true });
}
