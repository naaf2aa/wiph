import { NextResponse } from "next/server";
import { bad, fail } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { otpState } from "@/lib/auth/users";
import { allows, boardRules } from "@/lib/access";
import { bstatus, getBoard, getBoardPost } from "@/lib/boards";
import { castVote, pollEnded } from "@/lib/polls";
import { getT } from "@/i18n/server";

// 투표 내기: 그 게시판에 댓글을 쓸 수 있는 회원이 한 번
export async function POST(req: Request) {
  const t = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  if (!c?.user.nick) return bad(t("apiBoardsPoll.logInToVote"), 401);
  if (otpState(c.user) === "overdue" || c.user.block === "forever" || (c.user.blockUntil && Date.parse(c.user.blockUntil) > Date.now())) return bad(t("apiBoardsPoll.youCantVoteRight"), 403);
  const b = (await req.json().catch(() => ({}))) as { board?: string; no?: number; choices?: number[] };
  const board = await getBoard(String(b.board ?? ""));
  const p = board && (await getBoardPost(board.id, Number(b.no)));
  if (!board || !p?.poll || p.secret || bstatus(p) === "scheduled" || bstatus(p) === "gone") return bad(t("apiBoardsPoll.couldntFindThePoll"), 404);
  const rules = boardRules(board);
  if (!allows(c.user.grade, rules.read) || !allows(c.user.grade, rules.comment)) return bad(t("apiBoardsPoll.yourGradeCantVote"), 403);
  if (pollEnded(p.poll)) return bad(t("apiBoardsPoll.thisPollHasClosed"));
  const choices = [...new Set((b.choices ?? []).map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < p.poll!.options.length);
  if (!choices.length) return bad(t("apiBoardsPoll.chooseAnOption"));
  if (!p.poll.multi && choices.length > 1) return bad(t("apiBoardsPoll.youCanChooseOnly"));
  if (!(await castVote(board.id, p.no, c.user.sub, choices))) return bad(t("apiBoardsPoll.youAlreadyVoted"));
  const after = await getBoardPost(board.id, p.no);
  return NextResponse.json({ ok: true, votes: after?.pollVotes ?? {}, voters: after?.pollVoters ?? 0, mine: choices });
}
