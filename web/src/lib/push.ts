import "server-only";
import { createHash } from "node:crypto";
import webpush, { type PushSubscription } from "web-push";
import { DeleteCommand, GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, decryptFor, encryptFor, TABLE } from "./aws";
import { SITE_URL } from "@/site";

/* 웹 푸시(브라우저 알림). 설치하자마자 쓸 수 있다(AWS 승인·도메인 설정 없음).
   - 서버 열쇠(VAPID): 처음 쓸 때 만들어 SITE/PUSH에 둔다. 비밀 열쇠는 KMS로 암호화한다(문맥 user=vapid).
   - 구독: PUSH#<주소 해시>/META { endpoint, p256dh, auth, sub?, posts, replies, at }. GSI1PK PUSHSUBS(새 글 알림 돌릴 때)
     회원이 구독하면 USER#<sub>/PUSH#<해시>도 둬서 답글·언급 알림을 그 사람 기기로 보낸다.
   - 보낸 곳이 사라진 구독(404·410)은 지운다. */
const CTX = "vapid";
export type PushPayload = { title: string; body: string; url: string; tag?: string };
export type PushSub = { id: string; endpoint: string; p256dh: string; auth: string; sub?: string; posts: boolean; replies: boolean; at: string };
export const subId = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 32);

let keys: { pub: string; priv: string } | null = null;
async function vapid(): Promise<{ pub: string; priv: string }> {
  if (keys) return keys;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "PUSH" } }));
  if (r.Item?.publicKey) { keys = { pub: r.Item.publicKey, priv: await decryptFor(CTX, r.Item.privateEnc) }; return keys; }
  const k = webpush.generateVAPIDKeys();
  try {
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "PUSH", publicKey: k.publicKey, privateEnc: await encryptFor(CTX, k.privateKey), at: new Date().toISOString() }, ConditionExpression: "attribute_not_exists(PK)" }));
    keys = { pub: k.publicKey, priv: k.privateKey };
    return keys;
  } catch { keys = null; return vapid(); } // 동시에 만들었으면 먼저 만든 것을 쓴다
}
export async function publicKey(): Promise<string> { return (await vapid()).pub; }

export async function saveSub(s: Omit<PushSub, "id" | "at">): Promise<PushSub> {
  const id = subId(s.endpoint), at = new Date().toISOString();
  const prev = await getSub(id);
  if (prev?.sub && prev.sub !== s.sub) await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `USER#${prev.sub}`, SK: `PUSH#${id}` } }));
  const item: PushSub = { id, at, ...s };
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `PUSH#${id}`, SK: "META", GSI1PK: "PUSHSUBS", GSI1SK: at, ...item } }));
  if (s.sub) await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `USER#${s.sub}`, SK: `PUSH#${id}`, id } }));
  return item;
}
export async function getSub(id: string): Promise<PushSub | null> {
  if (!/^[0-9a-f]{32}$/.test(id)) return null;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `PUSH#${id}`, SK: "META" } }));
  return (r.Item as PushSub | undefined) ?? null;
}
export async function removeSub(id: string): Promise<void> {
  const s = await getSub(id);
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `PUSH#${id}`, SK: "META" } }));
  if (s?.sub) await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `USER#${s.sub}`, SK: `PUSH#${id}` } }));
}

/** 한 곳에 보내기. 사라진 구독이면 지우고 false */
async function sendOne(s: PushSub, p: PushPayload): Promise<boolean> {
  const k = await vapid();
  const sub: PushSubscription = { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } };
  try {
    await webpush.sendNotification(sub, JSON.stringify(p), { vapidDetails: { subject: SITE_URL.startsWith("https:") ? SITE_URL : "mailto:noreply@example.com", publicKey: k.pub, privateKey: k.priv }, TTL: 24 * 3600, urgency: "normal", timeout: 8000 });
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) await removeSub(s.id).catch(() => {});
    else console.error("push", code, (e as Error).message);
    return false;
  }
}

/** 회원의 기기들로(답글·언급·내 글 댓글) */
export async function pushToUser(userSub: string, p: PushPayload): Promise<void> {
  if (!TABLE) return;
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": `USER#${userSub}`, ":s": "PUSH#" } }));
  const subs = await Promise.all((r.Items ?? []).map((i) => getSub(String(i.id))));
  await Promise.all(subs.filter((s): s is PushSub => !!s && s.replies).map((s) => sendOne(s, p)));
}

/** 새 글 알림: 구독 목록을 한 쪽(page)씩 돌며 보낸다. 다음 쪽 위치를 돌려준다(없으면 끝). */
export async function broadcastPage(p: PushPayload, cursor?: Record<string, unknown>): Promise<{ sent: number; next?: Record<string, unknown> }> {
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "PUSHSUBS" }, Limit: 100, ExclusiveStartKey: cursor }));
  const subs = ((r.Items ?? []) as PushSub[]).filter((s) => s.posts);
  let sent = 0;
  for (let i = 0; i < subs.length; i += 10) sent += (await Promise.all(subs.slice(i, i + 10).map((s) => sendOne(s, p)))).filter(Boolean).length;
  return { sent, next: r.LastEvaluatedKey };
}
