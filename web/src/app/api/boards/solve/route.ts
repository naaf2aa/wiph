import { NextResponse } from "next/server";
import { GetCommand } from "@aws-sdk/lib-dynamodb";
import { bad, fail } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { OTP_REQUIRED, type User } from "@/lib/auth/users";
import { ddb, TABLE } from "@/lib/aws";
import { getBoard, getBoardPost, updateBoardPost } from "@/lib/boards";
import { bumpContent } from "@/lib/content-cache";
import { getT } from "@/i18n/server";

const isStaff = (u: User, otpVerified: boolean) => OTP_REQUIRED(u.grade) && !!(u.otp || u.passkey) && otpVerified;

// 질문 게시판: 글쓴이(또는 운영진)가 답 하나를 채택하거나 채택을 취소한다. sk가 null이면 취소
export async function POST(req: Request) {
  const t = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  if (!c?.user.nick) return fail("err.needLogin", 401);
  const b = (await req.json().catch(() => ({}))) as { board?: string; no?: number; sk?: string | null };
  const board = await getBoard(String(b.board ?? ""));
  if (!board?.qna) return bad(t("apiBoardsSolve.thisIsntAQ"));
  const p = await getBoardPost(board.id, Number(b.no));
  if (!p) return bad(t("apiBoardsPosts.couldntFindThePost"), 404);
  if (p.sub !== c.user.sub && !isStaff(c.user, c.session.otpVerified)) return bad(t("apiBoardsSolve.onlyThePersonWho"), 403);
  if (b.sk === null) { await updateBoardPost(board.id, p.no, { solved: null }); await bumpContent(); return NextResponse.json({ ok: true }); }
  const sk = String(b.sk ?? "");
  const cm = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `BPOST#${board.id}#${p.no}`, SK: sk } }))).Item as { sub?: string; deleted?: boolean } | undefined;
  if (!cm || cm.deleted) return bad(t("apiComments.couldntFindTheComment2"), 404);
  if (cm.sub === p.sub) return bad(t("apiBoardsSolve.youCantAcceptThe"));
  if (String(cm.sub ?? "").startsWith("bot-")) return bad(t("apiBoardsSolve.youCantAcceptA"));
  await updateBoardPost(board.id, p.no, { solved: sk });
  await bumpContent();
  return NextResponse.json({ ok: true });
}
