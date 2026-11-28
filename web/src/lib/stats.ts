import "server-only";
import { QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { ymd } from "./zone";
import { getZone } from "./zone-server";

/* 방문 통계: 쿠키나 IP 없이 하루 단위로 "주소별 조회 수"와 "들어온 경로별 수"만 센다.
   PK STAT#<KST 날짜>, SK TOTAL | P#<주소> | R#<경로 종류> | H#<들어온 사이트>. 400일 뒤 TTL로 지워진다. */
const siteDay = async (t = Date.now()) => ymd(await getZone(), t);

/** 들어온 경로 종류. 이름은 사전 admin source.<종류> */
export const SOURCES = ["direct", "youtube", "search", "sns", "other"] as const;
export function sourceOf(ref: string, selfHost: string): { kind: string; host?: string } | null {
  if (!ref) return { kind: "direct" };
  let host: string;
  try { host = new URL(ref).hostname.replace(/^www\.|^m\./, ""); } catch { return { kind: "direct" }; }
  if (host === selfHost) return null; // 사이트 안에서 옮겨 다닌 것
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return { kind: "youtube" };
  if (/(^|\.)(google\.[a-z.]+|naver\.com|daum\.net|bing\.com|duckduckgo\.com|search\.yahoo\.com|ecosia\.org)$/.test(host)) return { kind: "search", host };
  if (/(^|\.)(instagram\.com|facebook\.com|x\.com|twitter\.com|t\.co|threads\.net|kakao\.com|band\.us|reddit\.com|linkedin\.com)$/.test(host)) return { kind: "sns", host };
  return { kind: "other", host };
}

export async function addHit(path: string, src: { kind: string; host?: string } | null) {
  const pk = `STAT#${await siteDay()}`;
  const ttl = Math.floor(Date.now() / 1000) + 400 * 86400;
  const add = (sk: string) => ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: pk, SK: sk }, UpdateExpression: "ADD n :one SET #t = :ttl", ExpressionAttributeNames: { "#t": "ttl" }, ExpressionAttributeValues: { ":one": 1, ":ttl": ttl } }));
  await Promise.all([add("TOTAL"), add(`P#${path}`), ...(src ? [add(`R#${src.kind}`), ...(src.host ? [add(`H#${src.host}`)] : [])] : [])]);
}

/** 끝까지 읽음(글 화면에서 끝까지 내려가 일정 시간 머문 경우) */
export async function addRead(path: string) {
  const ttl = Math.floor(Date.now() / 1000) + 400 * 86400;
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `STAT#${await siteDay()}`, SK: `RD#${path}` }, UpdateExpression: "ADD n :one SET #t = :ttl", ExpressionAttributeNames: { "#t": "ttl" }, ExpressionAttributeValues: { ":one": 1, ":ttl": ttl } }));
}

export type StatSummary = { days: { day: string; n: number }[]; total: number; paths: [string, number][]; sources: [string, number][]; hosts: [string, number][]; reads: { path: string; views: number; reads: number }[] };
export async function summary(nDays: number): Promise<StatSummary> {
  const days = await Promise.all(Array.from({ length: nDays }, (_, i) => siteDay(Date.now() - (nDays - 1 - i) * 86400000)));
  const rows = await Promise.all(days.map(async (d) => {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p", ExpressionAttributeValues: { ":p": `STAT#${d}` } }));
    return (r.Items ?? []) as { SK: string; n: number }[];
  }));
  const sum = (prefix: string) => {
    const m = new Map<string, number>();
    rows.flat().filter((i) => i.SK.startsWith(prefix)).forEach((i) => m.set(i.SK.slice(prefix.length), (m.get(i.SK.slice(prefix.length)) ?? 0) + Number(i.n)));
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  const perDay = days.map((day, i) => ({ day, n: Number(rows[i].find((x) => x.SK === "TOTAL")?.n ?? 0) }));
  // 글별 읽기 비율: 글 화면(블로그 글, 게시판 글)만. 조회가 많은 순으로 20개
  const views = new Map(sum("P#")), rd = new Map(sum("RD#"));
  const reads = [...views].filter(([p]) => /^\/(posts\/|board\/[^/]+\/\d+$)/.test(p)).slice(0, 20).map(([path, v]) => ({ path, views: v, reads: Math.min(v, rd.get(path) ?? 0) }));
  return { days: perDay, total: perDay.reduce((a, b) => a + b.n, 0), paths: sum("P#").slice(0, 20), sources: sum("R#"), hosts: sum("H#").slice(0, 10), reads };
}
