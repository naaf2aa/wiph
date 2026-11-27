import { NextResponse } from "next/server";
import { bad } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { allows } from "@/lib/access";
import { resolveTarget, type CTarget } from "@/lib/comment-target";
import { isReaction } from "@/lib/reaction-kinds";
import { getReactions, setReaction } from "@/lib/reactions";

// 글 반응 누르기(로그인한 회원). 다시 누르면 취소
export async function POST(req: Request) {
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const c = await currentUser();
  if (!c?.user.nick) return bad("로그인하면 반응을 남길 수 있어요.", 401);
  if (c.user.block === "forever" || (c.user.blockUntil && Date.parse(c.user.blockUntil) > Date.now())) return bad("이용이 정지된 동안에는 반응을 남길 수 없어요.", 403);
  const b = (await req.json().catch(() => ({}))) as { target?: CTarget; e?: string };
  if (!isReaction(b.e)) return bad("반응을 골라 주세요.");
  const t = await resolveTarget(b.target, true);
  if (!t || !allows(c.user.grade, t.rules.read)) return bad("글을 찾지 못했어요.", 404);
  const mine = await setReaction(t.pk, c.user.sub, b.e);
  return NextResponse.json({ ok: true, mine, counts: (await getReactions(t.pk)).counts });
}
