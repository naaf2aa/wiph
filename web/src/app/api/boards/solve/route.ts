import { NextResponse } from "next/server";
import { GetCommand } from "@aws-sdk/lib-dynamodb";
import { bad } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { OTP_REQUIRED, type User } from "@/lib/auth/users";
import { ddb, TABLE } from "@/lib/aws";
import { getBoard, getBoardPost, updateBoardPost } from "@/lib/boards";
import { bumpContent } from "@/lib/content-cache";

const isStaff = (u: User, otpVerified: boolean) => OTP_REQUIRED(u.grade) && !!(u.otp || u.passkey) && otpVerified;

// 질문 게시판: 글쓴이(또는 운영진)가 답 하나를 채택하거나 채택을 취소한다. sk가 null이면 취소
export async function POST(req: Request) {
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const c = await currentUser();
  if (!c?.user.nick) return bad("로그인이 필요해요.", 401);
  const b = (await req.json().catch(() => ({}))) as { board?: string; no?: number; sk?: string | null };
  const board = await getBoard(String(b.board ?? ""));
  if (!board?.qna) return bad("질문 게시판이 아니에요.");
  const p = await getBoardPost(board.id, Number(b.no));
  if (!p) return bad("글을 찾지 못했어요.", 404);
  if (p.sub !== c.user.sub && !isStaff(c.user, c.session.otpVerified)) return bad("질문을 쓴 사람만 채택할 수 있어요.", 403);
  if (b.sk === null) { await updateBoardPost(board.id, p.no, { solved: null }); await bumpContent(); return NextResponse.json({ ok: true }); }
  const sk = String(b.sk ?? "");
  const cm = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `BPOST#${board.id}#${p.no}`, SK: sk } }))).Item as { sub?: string; deleted?: boolean } | undefined;
  if (!cm || cm.deleted) return bad("댓글을 찾지 못했어요.", 404);
  if (cm.sub === p.sub) return bad("질문한 사람의 댓글은 채택할 수 없어요.");
  if (String(cm.sub ?? "").startsWith("bot-")) return bad("AI 회원의 댓글은 채택할 수 없어요.");
  await updateBoardPost(board.id, p.no, { solved: sk });
  await bumpContent();
  return NextResponse.json({ ok: true });
}
