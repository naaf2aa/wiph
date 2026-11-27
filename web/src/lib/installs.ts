import "server-only";
import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { SITE_HOST } from "@/site";
import { TELEMETRY_URL } from "./telemetry";

/* 설치 현황(제작자 사이트 전용): 다른 설치들이 보낸 설치 보고(TELEM#<설치 번호>/META)를 모아 본다.
   설치 보고를 받는 주소(TELEMETRY_URL)의 사이트에서만 보인다. 배포판 설치에는 탭이 나오지 않는다. */
export const isMakerSite = () => SITE_HOST === new URL(TELEMETRY_URL).hostname;
export type Install = { id: string; domain: string; siteType: string; version: string; counts: Record<string, number>; firstAt: string; lastAt: string; pings: number; ours: boolean };
// 제작자가 만든 사이트: 제작자 도메인과 그 하위 주소(데모 등), 예전 판 시험 스택(example.invalid), 로컬
const MAKER = new URL(TELEMETRY_URL).hostname;
const isOurs = (d: string) => d === MAKER || d.endsWith(`.${MAKER}`) || d === "example.invalid" || d === "localhost";

export async function listInstalls(): Promise<Install[]> {
  if (!TABLE) return [];
  const out: Install[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :g", ExpressionAttributeValues: { ":g": "TELEM" }, ScanIndexForward: false, ExclusiveStartKey: start }));
    for (const it of r.Items ?? []) {
      const domain = String(it.domain ?? "");
      out.push({ id: String(it.PK).slice(6), domain, siteType: String(it.siteType ?? ""), version: String(it.version ?? ""), counts: (it.counts ?? {}) as Record<string, number>, firstAt: String(it.firstAt ?? ""), lastAt: String(it.lastAt ?? ""), pings: Number(it.pings ?? 0), ours: isOurs(domain) });
    }
    start = r.LastEvaluatedKey;
  } while (start);
  return out;
}
