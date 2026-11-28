import { NextResponse } from "next/server";
import { bad, fail } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { allows } from "@/lib/access";
import { resolveTarget, type CTarget } from "@/lib/comment-target";
import { isReaction } from "@/lib/reaction-kinds";
import { getReactions, setReaction } from "@/lib/reactions";
import { getT } from "@/i18n/server";

// 글 반응 누르기(로그인한 회원). 다시 누르면 취소
export async function POST(req: Request) {
  const tt = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  if (!c?.user.nick) return bad(tt("apiReactions.logInToReact"), 401);
  if (c.user.block === "forever" || (c.user.blockUntil && Date.parse(c.user.blockUntil) > Date.now())) return bad(tt("apiReactions.youCantReactWhile"), 403);
  const b = (await req.json().catch(() => ({}))) as { target?: CTarget; e?: string };
  if (!isReaction(b.e)) return bad(tt("apiReactions.chooseAReaction"));
  const t = await resolveTarget(b.target, true);
  if (!t || !allows(c.user.grade, t.rules.read)) return bad(tt("apiBoardsPosts.couldntFindThePost"), 404);
  const mine = await setReaction(t.pk, c.user.sub, b.e);
  return NextResponse.json({ ok: true, mine, counts: (await getReactions(t.pk)).counts });
}
