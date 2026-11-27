import { NextResponse } from "next/server";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { otpState, recordComment, type User } from "@/lib/auth/users";
import { getSettings } from "@/lib/settings";
import { bumpCmts } from "@/lib/boards";
import { resolveTarget, type CTarget } from "@/lib/comment-target";
import { allows, cleanAiLabel, LEVEL_NAME } from "@/lib/access";
import { addComment, commentAnchor, deleteComment, editComment, getComment } from "@/lib/comments";
import { notify, resolveMentions } from "@/lib/notify";
import { markPosted, screen } from "@/lib/moderation";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const MAX = 1000;
const blocked = (u: User) => u.block === "forever" || (!!u.blockUntil && Date.parse(u.blockUntil) > Date.now());
export type Target = CTarget;
const resolve = resolveTarget;

async function guard() {
  if (!(await sameOrigin())) return { err: bad("잘못된 요청이에요.", 403) };
  const c = await currentUser();
  if (!c) return { err: bad("로그인한 뒤에 쓸 수 있어요.", 401) };
  if (blocked(c.user)) return { err: bad("이용이 정지된 동안에는 댓글을 쓸 수 없어요.", 403) };
  return { c };
}
/** OTP 기한(가입 후 15일)이 지났는데 설정하지 않았으면 댓글을 쓰거나 고칠 수 없다. 지우기는 된다. */
const otpBlocked = (u: User) => otpState(u) === "overdue" ? bad("OTP 설정 기한이 지났어요. 내 정보에서 OTP를 설정하면 다시 댓글을 쓸 수 있어요.", 403) : null;
const isStaffSession = (u: User, otpVerified: boolean) => (u.grade === "admin" || u.grade === "staff") && (u.otp || u.passkey) && otpVerified;

// 댓글 쓰기. 새내기도 쓸 수 있다. OTP 기한이 지났으면 막는다(2026-11-19 정책 변경). 같은 사람은 10초에 한 번.
export async function POST(req: Request) {
  const g = await guard(); if (g.err) return g.err;
  const { user } = g.c!;
  const ob = otpBlocked(user); if (ob) return ob;
  const body = (await req.json().catch(() => ({}))) as { target?: Target; text?: string; parent?: string; ai?: string };
  const text = String(body.text ?? "").trim();
  if (!text) return bad("댓글 내용을 써 주세요.");
  if (text.length > MAX) return bad(`댓글은 ${MAX}자까지 쓸 수 있어요.`);
  const t = await resolve(body.target, true);
  if (!t || !allows(user.grade, t.rules.read)) return bad("댓글을 달 수 있는 글을 찾지 못했어요.", 404);
  if (!allows(user.grade, t.rules.comment)) return bad(`이곳은 ${LEVEL_NAME[t.rules.comment]}만 댓글을 쓸 수 있어요.`, 403);
  const blockedBy = await screen(user, text, "comment");
  if (blockedBy) return bad(blockedBy);
  const last = (user as User & { lastCommentAt?: string }).lastCommentAt;
  if (last && Date.now() - Date.parse(last) < 10_000) return bad("조금 천천히 써 주세요. 10초 뒤에 다시 달 수 있어요.", 429);
  // 답글: 맨 위 댓글 아래에 붙인다(답글에 답하면 그 답글의 부모로)
  let parent: { sk: string; sub: string } | undefined;
  if (body.parent) {
    const pc = await getComment(t.pk, String(body.parent));
    if (!pc) return bad("답글을 달 댓글을 찾지 못했어요.", 404);
    const top = pc.parent ? await getComment(t.pk, pc.parent) : pc;
    if (!top) return bad("답글을 달 댓글을 찾지 못했어요.", 404);
    parent = { sk: top.sk, sub: pc.sub };
  }
  // AI 표시: 그곳에서 이 회원이 댓글 AI를 쓸 수 있을 때만 붙는다(화면이 넣은 분량으로 정한다)
  const ai = allows(user.grade, t.rules.aiComment) ? cleanAiLabel(body.ai) : undefined;
  const sk = await addComment(t.pk, user.sub, text, parent?.sk, ai);
  if (t.board) await bumpCmts(t.board.id, t.board.no, 1);
  await markPosted(user, text, "comment");
  await notify({
    from: { sub: user.sub, nick: user.nick ?? "회원" }, title: t.title, snippet: text,
    href: `${t.href}?c=1#${commentAnchor(sk)}`, owner: t.owner, parentAuthor: parent?.sub, mentions: await resolveMentions(text),
  }).catch((e) => console.error("notify", e));
  const promoted = await recordComment(user.sub, (await getSettings()).promote).catch(() => false);
  return NextResponse.json({ ok: true, promoted });
}

// 내 댓글 고치기
export async function PATCH(req: Request) {
  const g = await guard(); if (g.err) return g.err;
  const { user } = g.c!;
  const ob = otpBlocked(user); if (ob) return ob;
  const body = (await req.json().catch(() => ({}))) as { target?: Target; sk?: string; text?: string; ai?: string };
  const text = String(body.text ?? "").trim();
  if (!text) return bad("내용을 써 주세요.");
  if (text.length > MAX) return bad(`댓글은 ${MAX}자까지 쓸 수 있어요.`);
  const t = await resolve(body.target, false);
  const cm = t && (await getComment(t.pk, String(body.sk ?? "")));
  if (!t || !cm) return bad("댓글을 찾지 못했어요.", 404);
  if (cm.sub !== user.sub || cm.deleted) return bad("내가 쓴 댓글만 고칠 수 있어요.", 403);
  const ai = (allows(user.grade, t.rules.aiComment) ? cleanAiLabel(body.ai) : undefined) ?? cm.ai;
  await editComment(t.pk, cm.sk, text, ai);
  return NextResponse.json({ ok: true });
}

// 지우기: 내 댓글, 또는 운영진(OTP 확인된 세션)
export async function DELETE(req: Request) {
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const c = await currentUser();
  if (!c) return bad("로그인이 필요해요.", 401);
  const body = (await req.json().catch(() => ({}))) as { target?: Target; sk?: string };
  const t = await resolve(body.target, false);
  const cm = t && (await getComment(t.pk, String(body.sk ?? "")));
  if (!t || !cm) return bad("댓글을 찾지 못했어요.", 404);
  if (cm.sub !== c.user.sub && !isStaffSession(c.user, c.session.otpVerified)) return bad("지울 수 있는 권한이 없어요.", 403);
  const n = await deleteComment(t.pk, cm.sk);
  if (t.board && n) await bumpCmts(t.board.id, t.board.no, -n);
  return NextResponse.json({ ok: true });
}
