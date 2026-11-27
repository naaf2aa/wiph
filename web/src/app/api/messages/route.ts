import { NextResponse } from "next/server";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { bad } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { otpState } from "@/lib/auth/users";
import { ddb, TABLE } from "@/lib/aws";
import { DM_MAX, dmOff, dmRateOk, inbox, markRead, sendDm, thread } from "@/lib/messages";
import { kstMdhm } from "@/lib/kst";
import { markPosted, screen } from "@/lib/moderation";

// 쪽지함 팝업: ?with=닉네임 이면 그 사람과의 대화(열면 읽음 처리), 없으면 쪽지함 목록
export async function GET(req: Request) {
  const c = await currentUser();
  if (!c?.user.nick) return bad("로그인이 필요해요.", 401);
  const sub = c.user.sub;
  const nick = new URL(req.url).searchParams.get("with")?.trim();
  if (!nick) {
    const list = await inbox(sub);
    return NextResponse.json({ list: list.map((x) => ({ nick: x.nick, last: x.last, at: kstMdhm(x.at), unread: x.unread, gone: x.nick === "탈퇴한 회원" })) }, { headers: { "cache-control": "no-store" } });
  }
  const n = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `NICK#${nick.toLowerCase()}`, SK: "META" } }))).Item;
  if (!n?.sub) return bad("받는 사람을 찾지 못했어요.", 404);
  const other = String(n.sub);
  if (other === sub) return bad("나에게는 보낼 수 없어요.");
  const [msgs, off] = await Promise.all([thread(sub, other), dmOff(other)]);
  await markRead(sub, other, msgs);
  const staff = c.user.grade === "admin" || c.user.grade === "staff";
  return NextResponse.json({
    nick: String(n.nick ?? nick), closed: (off && !staff) || other.startsWith("bot-"),
    msgs: msgs.map((m) => ({ sk: m.sk, mine: m.from === sub, text: m.text, at: kstMdhm(m.at), readAt: m.readAt ? kstMdhm(m.readAt) : null })),
  }, { headers: { "cache-control": "no-store" } });
}

// 쪽지 보내기 / 읽음 / 받지 않기 설정
export async function POST(req: Request) {
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const c = await currentUser();
  if (!c?.user.nick) return bad("로그인이 필요해요.", 401);
  const u = c.user;
  const b = (await req.json().catch(() => ({}))) as { action?: string; to?: string; text?: string; with?: string; off?: boolean };
  if (b.action === "settings") {
    await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `USER#${u.sub}`, SK: "META" }, UpdateExpression: "SET dmOff = :v", ExpressionAttributeValues: { ":v": !!b.off } }));
    return NextResponse.json({ ok: true });
  }
  if (b.action === "read") { await markRead(u.sub, String(b.with ?? "")); return NextResponse.json({ ok: true }); }
  if (u.block === "forever" || (u.blockUntil && Date.parse(u.blockUntil) > Date.now())) return bad("이용이 정지된 동안에는 쪽지를 보낼 수 없어요.", 403);
  if (otpState(u) === "overdue") return bad("OTP 설정 기한이 지나 지금은 쪽지를 보낼 수 없어요.", 403);
  const text = String(b.text ?? "").trim();
  if (!text) return bad("내용을 써 주세요.");
  if (text.length > DM_MAX) return bad(`쪽지는 ${DM_MAX}자까지 쓸 수 있어요.`);
  const nick = String(b.to ?? "").trim().toLowerCase();
  const n = nick ? (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `NICK#${nick}`, SK: "META" } }))).Item : null;
  const to = n?.sub as string | undefined;
  if (!to) return bad("받는 사람을 찾지 못했어요.", 404);
  if (to === u.sub) return bad("나에게는 보낼 수 없어요.");
  if (to.startsWith("bot-")) return bad("AI 회원에게는 쪽지를 보낼 수 없어요.");
  const isStaff = u.grade === "admin" || u.grade === "staff";
  if (!isStaff && (await dmOff(to))) return bad("이 회원은 쪽지를 받지 않아요.");
  const blockedBy = await screen(u, text, "dm");
  if (blockedBy) return bad(blockedBy);
  if (!(await dmRateOk(u.sub))) return bad("쪽지는 한 시간에 30통까지 보낼 수 있어요.", 429);
  await sendDm({ sub: u.sub, nick: u.nick! }, to, text);
  await markPosted(u, text, "dm");
  return NextResponse.json({ ok: true });
}
