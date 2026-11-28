import { NextResponse } from "next/server";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { bad, fail } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { otpState } from "@/lib/auth/users";
import { ddb, TABLE } from "@/lib/aws";
import { DM_MAX, dmOff, dmRateOk, inbox, markRead, sendDm, thread } from "@/lib/messages";
import { markPosted, screen } from "@/lib/moderation";
import { fmtMdhm } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

// 쪽지함 팝업: ?with=닉네임 이면 그 사람과의 대화(열면 읽음 처리), 없으면 쪽지함 목록
export async function GET(req: Request) {
  const t = await getT("public");
  const z = await getZone();
  const c = await currentUser();
  if (!c?.user.nick) return fail("err.needLogin", 401);
  const sub = c.user.sub;
  const nick = new URL(req.url).searchParams.get("with")?.trim();
  if (!nick) {
    const list = await inbox(sub);
    return NextResponse.json({ list: list.map((x) => ({ nick: x.nick, last: x.last, at: fmtMdhm(x.at, z), unread: x.unread, gone: x.gone })) }, { headers: { "cache-control": "no-store" } });
  }
  const n = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `NICK#${nick.toLowerCase()}`, SK: "META" } }))).Item;
  if (!n?.sub) return bad(t("apiMessages.couldntFindTheRecipient"), 404);
  const other = String(n.sub);
  if (other === sub) return bad(t("apiMessages.youCantSendA"));
  const [msgs, off] = await Promise.all([thread(sub, other), dmOff(other)]);
  await markRead(sub, other, msgs);
  const staff = c.user.grade === "admin" || c.user.grade === "staff";
  return NextResponse.json({
    nick: String(n.nick ?? nick), closed: (off && !staff) || other.startsWith("bot-"),
    msgs: msgs.map((m) => ({ sk: m.sk, mine: m.from === sub, text: m.text, at: fmtMdhm(m.at, z), readAt: m.readAt ? fmtMdhm(m.readAt, z) : null })),
  }, { headers: { "cache-control": "no-store" } });
}

// 쪽지 보내기 / 읽음 / 받지 않기 설정
export async function POST(req: Request) {
  const t = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  if (!c?.user.nick) return fail("err.needLogin", 401);
  const u = c.user;
  const b = (await req.json().catch(() => ({}))) as { action?: string; to?: string; text?: string; with?: string; off?: boolean };
  if (b.action === "settings") {
    await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `USER#${u.sub}`, SK: "META" }, UpdateExpression: "SET dmOff = :v", ExpressionAttributeValues: { ":v": !!b.off } }));
    return NextResponse.json({ ok: true });
  }
  if (b.action === "read") { await markRead(u.sub, String(b.with ?? "")); return NextResponse.json({ ok: true }); }
  if (u.block === "forever" || (u.blockUntil && Date.parse(u.blockUntil) > Date.now())) return bad(t("apiMessages.youCantSendMessages"), 403);
  if (otpState(u) === "overdue") return bad(t("apiMessages.yourOtpSetupDeadline"), 403);
  const text = String(b.text ?? "").trim();
  if (!text) return bad(t("boardForm.pleaseWriteTheContent"));
  if (text.length > DM_MAX) return bad(t("apiMessages.messagesCanBeUp", { DM_MAX }));
  const nick = String(b.to ?? "").trim().toLowerCase();
  const n = nick ? (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `NICK#${nick}`, SK: "META" } }))).Item : null;
  const to = n?.sub as string | undefined;
  if (!to) return bad(t("apiMessages.couldntFindTheRecipient"), 404);
  if (to === u.sub) return bad(t("apiMessages.youCantSendA"));
  if (to.startsWith("bot-")) return bad(t("apiMessages.youCantSendMessages2"));
  const isStaff = u.grade === "admin" || u.grade === "staff";
  if (!isStaff && (await dmOff(to))) return bad(t("apiMessages.thisMemberDoesntAccept"));
  const blockedBy = await screen(u, text, "dm");
  if (blockedBy) return bad(blockedBy);
  if (!(await dmRateOk(u.sub))) return bad(t("apiMessages.youCanSendUp"), 429);
  await sendDm({ sub: u.sub, nick: u.nick! }, to, text);
  await markPosted(u, text, "dm");
  return NextResponse.json({ ok: true });
}
