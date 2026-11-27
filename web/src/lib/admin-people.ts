import "server-only";
import { BatchGetCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { getComment } from "./comments";
import type { User } from "./auth/users";

/* 관리 화면: 회원 목록과 신고 목록 */
export async function listUsers(): Promise<User[]> {
  const out: User[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "USERS" }, ScanIndexForward: false, ExclusiveStartKey: start }));
    out.push(...((r.Items ?? []) as unknown as User[]).filter((u) => !u.withdrawnAt));
    start = r.LastEvaluatedKey;
  } while (start);
  return out;
}

async function nicks(subs: string[]): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  const uniq = [...new Set(subs.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 100) {
    const r = await ddb().send(new BatchGetCommand({ RequestItems: { [TABLE]: { Keys: uniq.slice(i, i + 100).map((s) => ({ PK: `USER#${s}`, SK: "META" })), ProjectionExpression: "#s, nick, withdrawnAt", ExpressionAttributeNames: { "#s": "sub" } } } }));
    for (const u of r.Responses?.[TABLE] ?? []) m.set(u.sub, u.withdrawnAt ? "탈퇴한 회원" : u.nick);
  }
  return m;
}

export type ReportRow = { pk: string; sk: string; at: string; reason: string; memo: string; reporter: string; kind: string; tpk: string; csk?: string; href: string; text: string | null; author: string };

export async function openReports(): Promise<ReportRow[]> {
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "REPORTS#open" }, ScanIndexForward: false, Limit: 200 }));
  const items = r.Items ?? [];
  const comments = await Promise.all(items.map((i) => (i.target?.type === "comment" ? getComment(i.target.pk, i.target.sk) : Promise.resolve(null))));
  const names = await nicks([...items.map((i) => i.reporter), ...comments.map((c) => c?.sub ?? "")]);
  return items.map((i, n) => ({
    pk: i.PK, sk: i.SK, at: i.at, reason: i.reason, memo: i.memo ?? "", reporter: names.get(i.reporter) ?? "알 수 없음",
    kind: i.target?.type, tpk: i.target?.pk, csk: i.target?.sk, href: i.target?.href ?? "/", text: i.target?.type === "comment" ? comments[n]?.text ?? null : "(게시판 글 신고)", author: comments[n] ? names.get(comments[n]!.sub) ?? "알 수 없음" : "-",
  }));
}

export async function closeReport(pk: string, sk: string, result: "kept" | "removed", by: string) {
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: pk, SK: sk }, UpdateExpression: "SET #s = :s, GSI1PK = :g, #r = :r, closedBy = :b, closedAt = :t", ExpressionAttributeNames: { "#s": "status", "#r": "result" }, ExpressionAttributeValues: { ":s": "closed", ":g": "REPORTS#closed", ":r": result, ":b": by, ":t": new Date().toISOString() }, ConditionExpression: "attribute_exists(PK)" }));
}
