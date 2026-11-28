import "server-only";
import { randomBytes } from "node:crypto";
import { BatchGetCommand, BatchWriteCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { pushToUser } from "./push";
import { getT } from "@/i18n/server";
import { mentionRe } from "./nick";

/* 사이트 안 알림. PK NOTIF#<받는 사람 sub>, SK <시각>#<id>. 90일 뒤 TTL로 지워진다.
   보낸 사람 닉네임은 보낸 때의 것을 적어 둔다(알림은 짧게 남는 기록이라 지금 이름을 다시 찾지 않는다). */
export type NotifType = "comment" | "reply" | "mention";
export type Notif = { sk: string; type: NotifType; from: string; title: string; snippet: string; href: string; at: string; read: boolean };

const TTL_DAYS = 90;
const MENTION_RE = mentionRe();

/** 댓글 본문에서 @닉네임을 찾아 sub로 바꾼다(없는 닉네임은 버림). 최대 10명. */
export async function resolveMentions(text: string): Promise<string[]> {
  const nicks = [...new Set([...text.matchAll(MENTION_RE)].map((m) => m[1].toLowerCase()))].slice(0, 10);
  if (!nicks.length) return [];
  const r = await ddb().send(new BatchGetCommand({ RequestItems: { [TABLE]: { Keys: nicks.map((n) => ({ PK: `NICK#${n}`, SK: "META" })) } } }));
  return (r.Responses?.[TABLE] ?? []).map((i) => String(i.sub));
}

/** 받는 사람마다 하나씩. 같은 사람이 여러 이유로 걸리면 언급 > 답글 > 내 글 댓글 순으로 하나만, 나 자신에게는 보내지 않는다. */
export async function notify(input: { from: { sub: string; nick: string }; title: string; snippet: string; href: string; owner?: string; parentAuthor?: string; mentions: string[] }) {
  const pick = new Map<string, NotifType>();
  const put = (sub: string | undefined, t: NotifType) => { if (sub && sub !== input.from.sub && !pick.has(sub)) pick.set(sub, t); };
  input.mentions.forEach((s) => put(s, "mention"));
  put(input.parentAuthor, "reply");
  put(input.owner, "comment");
  if (!pick.size) return;
  const at = new Date().toISOString();
  const ttl = Math.floor(Date.now() / 1000) + TTL_DAYS * 86400;
  const snippet = input.snippet.replace(/\s+/g, " ").slice(0, 80);
  const items = [...pick].map(([to, type]) => ({ PutRequest: { Item: { PK: `NOTIF#${to}`, SK: `${at}#${randomBytes(3).toString("hex")}`, type, from: input.from.nick, title: input.title.slice(0, 80), snippet, href: input.href, at, read: false, ttl } } }));
  for (let i = 0; i < items.length; i += 25) await ddb().send(new BatchWriteCommand({ RequestItems: { [TABLE]: items.slice(i, i + 25) } }));
  // 웹 푸시를 켠 기기로도 보낸다(실패해도 사이트 안 알림은 남는다)
  const t = await getT("public");
  await Promise.all([...pick].map(([to, type]) => pushToUser(to, { title: t(`notif.what.${type}`, { from: input.from.nick }), body: `${input.title.slice(0, 40)} · ${snippet}`, url: input.href, tag: `n-${to}` }).catch(() => {})));
}

export async function listNotifs(sub: string, limit = 50): Promise<Notif[]> {
  if (!TABLE) return [];
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p", ExpressionAttributeValues: { ":p": `NOTIF#${sub}` }, ScanIndexForward: false, Limit: limit }));
  return (r.Items ?? []).map((i) => ({ sk: i.SK, type: i.type, from: i.from, title: i.title, snippet: i.snippet, href: i.href, at: i.at, read: !!i.read }));
}

/** 최근 50개 안에서 안 읽은 수(머리말 표시용, 50 이상은 "50+") */
export async function unreadCount(sub: string): Promise<number> {
  return (await listNotifs(sub)).filter((n) => !n.read).length;
}

export async function markAllRead(sub: string): Promise<void> {
  const unread = (await listNotifs(sub, 100)).filter((n) => !n.read);
  for (const n of unread) {
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `NOTIF#${sub}`, SK: n.sk, type: n.type, from: n.from, title: n.title, snippet: n.snippet, href: n.href, at: n.at, read: true, ttl: Math.floor(Date.parse(n.at) / 1000) + TTL_DAYS * 86400 } }));
  }
}
