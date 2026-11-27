import "server-only";
import { GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";

/* 게시판 투표. 글을 쓸 때만 붙이고(고칠 때는 못 바꾼다), 한 사람 한 번, 바꿀 수 없다.
   글 항목: poll { options[], multi, endsAt? }, pollVotes { "0": n, … }, pollVoters n
   누가 냈는지: BPOST#<게시판>#<번호> / VOTE#<sub> { choices[] }(운영진도 누가 무엇을 골랐는지 보지 않는다) */
export type Poll = { options: string[]; multi: boolean; endsAt?: string };
export const POLL_MAX = 6;
const pad6 = (n: number) => String(n).padStart(6, "0");

export function cleanPoll(v: unknown): Poll | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as { options?: unknown; multi?: unknown; endsAt?: unknown };
  const options = Array.isArray(o.options) ? [...new Set(o.options.map((x) => String(x).trim().slice(0, 60)).filter(Boolean))].slice(0, POLL_MAX) : [];
  if (options.length < 2) return undefined;
  // 마감: 지금부터 10분 뒤 ~ 1년 안. 비우면 마감 없음
  const t = o.endsAt ? Date.parse(String(o.endsAt)) : NaN;
  if (o.endsAt && (Number.isNaN(t) || t < Date.now() + 10 * 60_000 || t > Date.now() + 366 * 86400000)) return undefined;
  return { options, multi: !!o.multi, ...(Number.isNaN(t) ? {} : { endsAt: new Date(t).toISOString() }) };
}
export const pollInit = (p: Poll) => ({ poll: p, pollVotes: Object.fromEntries(p.options.map((_, i) => [String(i), 0])), pollVoters: 0 });
export const pollEnded = (p: Poll) => !!p.endsAt && Date.parse(p.endsAt) <= Date.now();

export async function myVote(board: string, no: number, sub: string): Promise<number[] | null> {
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `BPOST#${board}#${no}`, SK: `VOTE#${sub}` } }));
  return (r.Item?.choices as number[] | undefined) ?? null;
}

/** 투표하기. 이미 했으면 false */
export async function castVote(board: string, no: number, sub: string, choices: number[]): Promise<boolean> {
  const names: Record<string, string> = { "#v": "pollVotes", "#n": "pollVoters" }, vals: Record<string, number> = { ":one": 1 };
  const adds = choices.map((c, i) => { names[`#k${i}`] = String(c); return `#v.#k${i} :one`; });
  try {
    await ddb().send(new TransactWriteCommand({ TransactItems: [
      { Put: { TableName: TABLE, Item: { PK: `BPOST#${board}#${no}`, SK: `VOTE#${sub}`, choices, at: new Date().toISOString() }, ConditionExpression: "attribute_not_exists(PK)" } },
      { Update: { TableName: TABLE, Key: { PK: `BOARD#${board}`, SK: `POST#${pad6(no)}` }, UpdateExpression: `ADD ${[...adds, "#n :one"].join(", ")}`, ExpressionAttributeNames: names, ExpressionAttributeValues: vals, ConditionExpression: "attribute_exists(poll)" } },
    ] }));
    return true;
  } catch (e) {
    if ((e as { name?: string }).name === "TransactionCanceledException") return false;
    throw e;
  }
}
