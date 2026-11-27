import { NextResponse } from "next/server";
import { bad } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { otpState } from "@/lib/auth/users";
import { allows, boardRules } from "@/lib/access";
import { bstatus, getBoard, getBoardPost } from "@/lib/boards";
import { castVote, pollEnded } from "@/lib/polls";

// 투표 내기: 그 게시판에 댓글을 쓸 수 있는 회원이 한 번
export async function POST(req: Request) {
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const c = await currentUser();
  if (!c?.user.nick) return bad("로그인하면 투표할 수 있어요.", 401);
  if (otpState(c.user) === "overdue" || c.user.block === "forever" || (c.user.blockUntil && Date.parse(c.user.blockUntil) > Date.now())) return bad("지금은 투표할 수 없어요.", 403);
  const b = (await req.json().catch(() => ({}))) as { board?: string; no?: number; choices?: number[] };
  const board = await getBoard(String(b.board ?? ""));
  const p = board && (await getBoardPost(board.id, Number(b.no)));
  if (!board || !p?.poll || p.secret || bstatus(p) === "scheduled" || bstatus(p) === "gone") return bad("투표를 찾지 못했어요.", 404);
  const rules = boardRules(board);
  if (!allows(c.user.grade, rules.read) || !allows(c.user.grade, rules.comment)) return bad("이 게시판에서는 투표할 수 없는 등급이에요.", 403);
  if (pollEnded(p.poll)) return bad("끝난 투표예요.");
  const choices = [...new Set((b.choices ?? []).map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < p.poll!.options.length);
  if (!choices.length) return bad("고를 것을 골라 주세요.");
  if (!p.poll.multi && choices.length > 1) return bad("하나만 고를 수 있어요.");
  if (!(await castVote(board.id, p.no, c.user.sub, choices))) return bad("이미 투표했어요.");
  const after = await getBoardPost(board.id, p.no);
  return NextResponse.json({ ok: true, votes: after?.pollVotes ?? {}, voters: after?.pollVoters ?? 0, mine: choices });
}
