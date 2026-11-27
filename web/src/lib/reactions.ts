import "server-only";
import { GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { REACTIONS, type ReactionId } from "./reaction-kinds";

/* 글 반응(블로그 글, 게시판 글). 한 사람이 글 하나에 하나만 고르고, 다시 누르면 취소, 다른 걸 누르면 바뀐다.
   <글 열쇠> / REACT#<sub> { e }, <글 열쇠> / REACTS { <반응>: 개수 }. 글 열쇠는 댓글과 같다(POST#…, BPOST#…). */
export async function getReactions(pk: string, sub?: string): Promise<{ counts: Record<string, number>; mine: ReactionId | null }> {
  if (!TABLE) return { counts: {}, mine: null };
  const [c, m] = await Promise.all([
    ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: pk, SK: "REACTS" } })),
    sub ? ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: pk, SK: `REACT#${sub}` } })) : Promise.resolve({ Item: undefined }),
  ]);
  const counts = Object.fromEntries(REACTIONS.map(([k]) => [k, Math.max(0, Number(c.Item?.[k] ?? 0))]));
  return { counts, mine: (m.Item?.e as ReactionId) ?? null };
}

export async function setReaction(pk: string, sub: string, e: ReactionId): Promise<ReactionId | null> {
  const prev = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: pk, SK: `REACT#${sub}` } }))).Item?.e as ReactionId | undefined;
  const next = prev === e ? null : e;
  const adds: string[] = [], vals: Record<string, number> = {}, names: Record<string, string> = {};
  if (prev) { adds.push("#p :m"); names["#p"] = prev; vals[":m"] = -1; }
  if (next) { adds.push("#n :o"); names["#n"] = next; vals[":o"] = 1; }
  await ddb().send(new TransactWriteCommand({ TransactItems: [
    next ? { Put: { TableName: TABLE, Item: { PK: pk, SK: `REACT#${sub}`, e: next, at: new Date().toISOString() } } } : { Delete: { TableName: TABLE, Key: { PK: pk, SK: `REACT#${sub}` } } },
    { Update: { TableName: TABLE, Key: { PK: pk, SK: "REACTS" }, UpdateExpression: `ADD ${adds.join(", ")}`, ExpressionAttributeNames: names, ExpressionAttributeValues: vals } },
  ] }));
  return next;
}
