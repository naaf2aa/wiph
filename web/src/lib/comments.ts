import "server-only";
import { randomBytes } from "node:crypto";
import { BatchGetCommand, DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import type { Grade } from "./auth/users";
import type { AiLabel } from "./access";
import { getT } from "@/i18n/server";

/* 댓글: PK = 글의 키(블로그 POST#<slug>, 게시판 BPOST#<게시판>#<번호>), SK CMT#<작성 시각>#<id>. 작성자는 sub로만 저장하고, 화면에 그릴 때 지금 닉네임을 찾아 붙인다
   (닉네임을 바꾸면 지난 댓글 이름도 바뀌고, 탈퇴하면 "탈퇴한 회원"으로 보인다). */
export type CommentRow = { sk: string; sub: string; text: string; at: string; edited?: boolean; parent?: string; deleted?: boolean; ai?: AiLabel };
export type CommentView = CommentRow & { nick: string; grade: Grade | null; bot?: boolean };

export async function listComments(pk: string): Promise<CommentView[]> {
  const t = await getT("public");
  if (!TABLE) return [];
  const r = await ddb().send(new QueryCommand({
    TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :c)",
    ExpressionAttributeValues: { ":p": pk, ":c": "CMT#" },
  }));
  const rows = (r.Items ?? []).map((i) => ({ sk: i.SK, sub: i.sub, text: i.text, at: i.at, edited: i.edited, parent: i.parent, deleted: i.deleted, ai: i.ai }) as CommentRow);
  const subs = [...new Set(rows.map((x) => x.sub))];
  const people = new Map<string, { nick: string; grade: Grade } | null>();
  const bots = new Set<string>(); // AI 회원(탈퇴했어도 표시는 남긴다)
  for (let i = 0; i < subs.length; i += 100) {
    const g = await ddb().send(new BatchGetCommand({ RequestItems: { [TABLE]: { Keys: subs.slice(i, i + 100).map((s) => ({ PK: `USER#${s}`, SK: "META" })), ProjectionExpression: "#s, nick, grade, withdrawnAt, bot", ExpressionAttributeNames: { "#s": "sub" } } } }));
    for (const u of g.Responses?.[TABLE] ?? []) { people.set(u.sub, u.withdrawnAt ? null : { nick: u.nick, grade: u.grade }); if (u.bot) bots.add(u.sub); }
  }
  return rows.map((x) => {
    const p = people.get(x.sub);
    const bot = bots.has(x.sub);
    return { ...x, nick: p?.nick ?? (bot ? t("comments.formerAiMember") : t("comments.formerMember")), grade: p?.grade ?? null, ...(bot ? { bot: true } : {}) };
  });
}

export async function countComments(pk: string): Promise<number> {
  if (!TABLE) return 0;
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, Select: "COUNT", KeyConditionExpression: "PK = :p AND begins_with(SK, :c)", ExpressionAttributeValues: { ":p": pk, ":c": "CMT#" } }));
  return r.Count ?? 0;
}

export async function getComment(pk: string, sk: string): Promise<CommentRow | null> {
  if (!sk.startsWith("CMT#") || !/^(POST#|BPOST#)/.test(pk)) return null;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: pk, SK: sk } }));
  return r.Item ? ({ sk: r.Item.SK, sub: r.Item.sub, text: r.Item.text, at: r.Item.at, edited: r.Item.edited, parent: r.Item.parent, deleted: r.Item.deleted, ai: r.Item.ai } as CommentRow) : null;
}

/** 댓글 달기. 답글이면 parent에 맨 위 댓글의 SK를 넣는다(답글의 답글도 같은 맨 위 댓글 아래로, 한 단계만). */
export async function addComment(pk: string, sub: string, text: string, parent?: string, ai?: AiLabel): Promise<string> {
  const at = new Date().toISOString();
  const sk = `CMT#${at}#${randomBytes(4).toString("hex")}`;
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: pk, SK: sk, sub, text, at, ...(parent ? { parent } : {}), ...(ai ? { ai } : {}) } }));
  return sk;
}
/** 화면 주소의 #c-<id>에 쓰는 짧은 id */
export const commentAnchor = (sk: string) => `c-${sk.slice(-8)}`;

/** 고치기. ai를 주면 표시를 바꾼다(한 번 붙은 표시는 빼지 않는다: 부르는 쪽에서 기존 값을 넘긴다) */
export async function editComment(pk: string, sk: string, text: string, ai?: AiLabel): Promise<void> {
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: pk, SK: sk }, UpdateExpression: `SET #t = :t, edited = :e, editedAt = :a${ai ? ", ai = :ai" : ""}`, ExpressionAttributeNames: { "#t": "text" }, ExpressionAttributeValues: { ":t": text, ":e": true, ":a": new Date().toISOString(), ...(ai ? { ":ai": ai } : {}) }, ConditionExpression: "attribute_exists(PK)" }));
}

/** 지우기. 답글이 달린 맨 위 댓글은 "삭제된 댓글"로 자리만 남긴다(답글이 흩어지지 않게). 답글이 다 지워진 빈 자리는 함께 지운다.
 *  돌려주는 값: 실제로 줄어든 댓글 수(게시판 댓글 수 갱신용). */
export async function deleteComment(pk: string, sk: string): Promise<number> {
  const all = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :c)", ExpressionAttributeValues: { ":p": pk, ":c": "CMT#" }, ProjectionExpression: "SK, parent, deleted" }));
  const rows = all.Items ?? [];
  const me = rows.find((i) => i.SK === sk);
  if (!me) return 0;
  const replies = rows.filter((i) => i.parent === sk);
  if (replies.length) {
    await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: pk, SK: sk }, UpdateExpression: "SET deleted = :t, #x = :e REMOVE ai", ExpressionAttributeNames: { "#x": "text" }, ExpressionAttributeValues: { ":t": true, ":e": "" } }));
    return 1;
  }
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: pk, SK: sk } }));
  // 마지막 답글을 지워서 부모가 빈 자리만 남았다면 부모도 지운다
  if (me.parent) {
    const parent = rows.find((i) => i.SK === me.parent);
    const left = rows.filter((i) => i.parent === me.parent && i.SK !== sk);
    if (parent?.deleted && !left.length) await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: pk, SK: me.parent } }));
  }
  return 1;
}

/** 신고 이유 id(화면 이름은 사전 report.reason.<id>). 예전 신고는 한국어 이름으로 저장돼 있다 */
export const REPORT_REASONS = ["spam", "abuse", "privacy", "copyright", "etc"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
const LEGACY_REASON: Record<string, ReportReason> = { "스팸·광고": "spam", "욕설·비하": "abuse", "개인정보 노출": "privacy", "저작권 침해": "copyright", "기타": "etc" }; // i18n-ok
/** 받은 값(id 또는 예전 한국어 이름)을 id로. 모르는 값이면 null */
export const reportReasonId = (v: string): ReportReason | null => ((REPORT_REASONS as readonly string[]).includes(v) ? (v as ReportReason) : LEGACY_REASON[v] ?? null);

/** 신고: REPORT#<연월> 아래에 쌓고, 관리 화면에서 본다. 신고한 사람은 운영진에게만 보인다. */
export async function addReport(target: { type: "comment" | "bpost"; pk: string; sk?: string; href: string }, reason: string, memo: string, reporter: string) {
  const at = new Date().toISOString();
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `REPORT#${at.slice(0, 7)}`, SK: `${at}#${randomBytes(4).toString("hex")}`, GSI1PK: "REPORTS#open", GSI1SK: at, target, reason, memo, reporter, at, status: "open" } }));
}
