import "server-only";
import { DeleteCommand, GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";

/* 읽기 목록(나중에 읽을 글). 회원만, 본인에게만 보인다.
   USER#<sub> / SAVE#<글 열쇠>  { key, title, href, where, at }
   글 열쇠: post:<slug> | bpost:<게시판>:<번호> */
export type Saved = { key: string; title: string; href: string; where: string; at: string };
export const MAX_SAVED = 500;
const sk = (key: string) => `SAVE#${key}`;
export const KEY_RE = /^(post:[a-z0-9-]{1,80}|bpost:[a-z0-9-]{1,64}:\d{1,7})$/;

export async function listSaved(sub: string): Promise<Saved[]> {
  if (!TABLE) return [];
  const out: Saved[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": `USER#${sub}`, ":s": "SAVE#" }, ExclusiveStartKey: start }));
    out.push(...((r.Items ?? []) as Saved[]).map(({ key, title, href, where, at }) => ({ key, title, href, where, at })));
    start = r.LastEvaluatedKey;
  } while (start);
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
export async function isSaved(sub: string, key: string): Promise<boolean> {
  if (!TABLE || !KEY_RE.test(key)) return false;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `USER#${sub}`, SK: sk(key) }, ProjectionExpression: "PK" }));
  return !!r.Item;
}
export async function addSaved(sub: string, s: Omit<Saved, "at">): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `USER#${sub}`, SK: sk(s.key), ...s, at: new Date().toISOString() } }));
}
export async function removeSaved(sub: string, key: string): Promise<void> {
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `USER#${sub}`, SK: sk(key) } }));
}
