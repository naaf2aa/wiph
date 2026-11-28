import { NextResponse } from "next/server";
import { bad, fail } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { getBoard } from "@/lib/boards";
import { resolveTarget } from "@/lib/comment-target";
import { allows } from "@/lib/access";
import { addSaved, KEY_RE, listSaved, MAX_SAVED, removeSaved } from "@/lib/saved";
import { getT } from "@/i18n/server";

// 읽기 목록에 넣기·빼기. 제목과 주소는 서버가 글을 찾아 적는다(비밀글·공개 전 글은 넣을 수 없다).
export async function POST(req: Request) {
  const tt = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  if (!c) return bad(tt("apiMeSaved.logInToUse"), 401);
  const b = (await req.json().catch(() => ({}))) as { key?: string; on?: boolean };
  const key = String(b.key ?? "");
  if (!KEY_RE.test(key)) return bad(tt("apiBoardsPosts.couldntFindThePost"), 404);
  if (!b.on) { await removeSaved(c.user.sub, key); return NextResponse.json({ ok: true, on: false }); }
  const [kind, a, n] = key.split(":");
  const t = await resolveTarget(kind === "post" ? { type: "post", slug: a } : { type: "bpost", board: a, no: Number(n) }, true);
  if (!t || !allows(c.user.grade, t.rules.read)) return bad(tt("apiMeSaved.thisPostCantBe"), 404);
  if ((await listSaved(c.user.sub)).length >= MAX_SAVED) return bad(tt("apiMeSaved.theReadingListHolds", { MAX_SAVED }));
  const where = kind === "post" ? tt("apiMeSaved.blog") : ((await getBoard(a))?.name ?? tt("nav.boards"));
  await addSaved(c.user.sub, { key, title: t.title, href: t.href, where });
  return NextResponse.json({ ok: true, on: true });
}
