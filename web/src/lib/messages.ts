import "server-only";
import { randomBytes } from "node:crypto";
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { getUser } from "./auth/users";
import { pushToUser } from "./push";
import { getT } from "@/i18n/server";

/* 쪽지(회원끼리 1:1). 운영진도 읽지 않는다(신고가 들어오면 신고 내용만 본다).
   대화: DM#<작은 sub>#<큰 sub> / MSG#<시각>#<id> { from, text, at, readAt? }. 1년 뒤 TTL로 지워진다.
   readAt: 받는 사람이 처음 열어 본 시각(보낸 사람에게 "읽음 · 시각"으로 보인다).
   쪽지함: USER#<sub> / DMBOX#<상대 sub> { other, last, at, unread }
   받지 않기: USER#<sub>/META의 dmOff */
export type DmBox = { other: string; nick: string; gone: boolean; last: string; at: string; unread: number };
export type DmMsg = { sk: string; from: string; text: string; at: string; readAt?: string };
export const DM_MAX = 1000;
const threadPk = (a: string, b: string) => `DM#${[a, b].sort().join("#")}`;

export async function inbox(sub: string): Promise<DmBox[]> {
  const t = await getT("public");
  if (!TABLE) return [];
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": `USER#${sub}`, ":s": "DMBOX#" } }));
  const rows = (r.Items ?? []) as { other: string; last: string; at: string; unread?: number }[];
  const users = await Promise.all(rows.map((x) => getUser(x.other).catch(() => null)));
  return rows.map((x, i) => ({ other: x.other, gone: !users[i] || !!users[i]!.withdrawnAt, nick: users[i] && !users[i]!.withdrawnAt ? users[i]!.nick ?? t("apiComments.member") : t("comments.formerMember"), last: x.last, at: x.at, unread: Number(x.unread ?? 0) })).sort((a, b) => b.at.localeCompare(a.at));
}
export async function unreadDms(sub: string): Promise<number> {
  return (await inbox(sub)).reduce((a, b) => a + b.unread, 0);
}
export async function thread(sub: string, other: string, limit = 100): Promise<DmMsg[]> {
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": threadPk(sub, other), ":s": "MSG#" }, ScanIndexForward: false, Limit: limit }));
  return ((r.Items ?? []) as { SK: string; from: string; text: string; at: string; readAt?: string }[]).map((m) => ({ sk: m.SK, from: m.from, text: m.text, at: m.at, ...(m.readAt ? { readAt: m.readAt } : {}) })).reverse();
}
/** 쪽지함 숫자를 0으로, 상대가 보낸 안 읽은 쪽지에 읽은 시각을 남긴다. msgs: 방금 읽어 온 대화(있으면 다시 읽지 않는다) */
export async function markRead(sub: string, other: string, msgs?: DmMsg[]): Promise<string | null> {
  if (!other) return null;
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `USER#${sub}`, SK: `DMBOX#${other}` }, UpdateExpression: "SET unread = :z", ConditionExpression: "attribute_exists(PK)", ExpressionAttributeValues: { ":z": 0 } })).catch(() => {});
  const list = msgs ?? (await thread(sub, other));
  const todo = list.filter((m) => m.from === other && !m.readAt);
  if (!todo.length) return null;
  const now = new Date().toISOString();
  await Promise.all(todo.map((m) => ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: threadPk(sub, other), SK: m.sk }, UpdateExpression: "SET readAt = :t", ConditionExpression: "attribute_exists(PK) AND attribute_not_exists(readAt)", ExpressionAttributeValues: { ":t": now } })).catch(() => {})));
  for (const m of todo) m.readAt = now;
  return now;
}

export async function sendDm(from: { sub: string; nick: string }, to: string, text: string): Promise<void> {
  const t = await getT("public");
  const at = new Date().toISOString(), last = text.replace(/\s+/g, " ").slice(0, 80);
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: threadPk(from.sub, to), SK: `MSG#${at}#${randomBytes(3).toString("hex")}`, from: from.sub, text, at, ttl: Math.floor(Date.now() / 1000) + 365 * 86400 } }));
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `USER#${from.sub}`, SK: `DMBOX#${to}`, other: to, last, at, unread: 0 } }));
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `USER#${to}`, SK: `DMBOX#${from.sub}` }, UpdateExpression: "SET #o = :o, #l = :l, #a = :a ADD unread :one", ExpressionAttributeNames: { "#o": "other", "#l": "last", "#a": "at" }, ExpressionAttributeValues: { ":o": from.sub, ":l": last, ":a": at, ":one": 1 } }));
  await pushToUser(to, { title: t("messages.messageFrom", { nick: from.nick }), body: last, url: `/messages/${encodeURIComponent(from.nick)}`, tag: `dm-${from.sub}` }).catch(() => {});
}

/** 한 시간에 30통까지(도배·스팸 막기) */
export async function dmRateOk(sub: string): Promise<boolean> {
  const hour = Math.floor(Date.now() / 3600000);
  try {
    await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `USER#${sub}`, SK: `DMRATE#${hour}` }, UpdateExpression: "ADD n :one SET #t = :ttl", ConditionExpression: "attribute_not_exists(n) OR n < :max", ExpressionAttributeNames: { "#t": "ttl" }, ExpressionAttributeValues: { ":one": 1, ":max": 30, ":ttl": Math.floor(Date.now() / 1000) + 7200 } }));
    return true;
  } catch { return false; }
}
export async function dmOff(sub: string): Promise<boolean> {
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `USER#${sub}`, SK: "META" }, ProjectionExpression: "dmOff" }));
  return !!r.Item?.dmOff;
}
