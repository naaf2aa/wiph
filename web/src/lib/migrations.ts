import "server-only";
import { GetCommand, PutCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { firstPhoto } from "./boards";
import { bumpContent } from "./content-cache";
import type { Photo } from "./types";
import { ddb, TABLE } from "./aws";
import { getT } from "@/i18n/server";

/* 데이터 변경(마이그레이션). 새 버전이 예전 데이터 모양을 바꿔야 할 때 여기에 순서대로 더한다.
   SITE/SCHEMA 에 마지막으로 마친 번호(v)를 두고, 앱이 처음 뜰 때(Lambda 인스턴스마다 한 번) 남은 것을 실행한다.
   동시에 여러 인스턴스가 뜨면 잠금(lockUntil)을 잡은 하나만 실행한다. 실패하면 멈추고 error 를 남겨 관리 화면에 보인다.
   각 단계는 여러 번 실행돼도 같은 결과가 나오게(멱등) 쓴다. */
type Migration = { v: number; name: string; run: () => Promise<void> };

export const MIGRATIONS: Migration[] = [
  { v: 1, name: "기준점(0.9.0 데이터 모양)", run: async () => {} }, // 내부 이름 i18n-ok
  { v: 2, name: "0.10.0: 게시판 글의 대표 사진(thumb) 채우기", run: fillBoardThumbs }, // 내부 이름 i18n-ok
];
export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].v;

export type SchemaState = { v: number; error?: string; at?: string };
let done: Promise<void> | null = null;

/** 남은 데이터 변경을 실행한다. 인스턴스마다 한 번만 실제로 확인한다 */
export function ensureMigrated(): Promise<void> {
  if (!TABLE) return Promise.resolve();
  return (done ??= run().catch((e) => { done = null; console.error("migration", e); }));
}

async function run(): Promise<void> {
  const tt = await getT("public");
  const st = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "SCHEMA" } }))).Item as (SchemaState & { lockUntil?: number }) | undefined;
  const from = Number(st?.v ?? 0);
  if (from >= SCHEMA_VERSION) return;
  const now = Date.now();
  try {
    await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "SCHEMA" }, UpdateExpression: "SET lockUntil = :u", ConditionExpression: "attribute_not_exists(lockUntil) OR lockUntil < :n", ExpressionAttributeValues: { ":u": now + 5 * 60000, ":n": now } }));
  } catch { done = null; return; } // 다른 인스턴스가 실행 중
  let v = from;
  try {
    for (const m of MIGRATIONS.filter((x) => x.v > from)) { await m.run(); v = m.v; }
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "SCHEMA", v, at: new Date().toISOString() } }));
    if (v > from) await bumpContent(); // 바뀐 데이터가 화면 캐시에 반영되게
  } catch (e) {
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "SCHEMA", v, error: tt("migrations.step", { v: v + 1, message: (e as Error).message }).slice(0, 500), at: new Date().toISOString() } }));
    throw e;
  }
}

export async function schemaState(): Promise<SchemaState> {
  if (!TABLE) return { v: SCHEMA_VERSION };
  const st = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "SCHEMA" } }))).Item as SchemaState | undefined;
  return { v: Number(st?.v ?? 0), error: st?.error, at: st?.at };
}

/** v2: 사진이 있는 게시판 글에 대표 사진(갤러리 목록용)을 채운다. 이미 있으면 건너뛴다 */
async function fillBoardThumbs(): Promise<void> {
  let start: Record<string, unknown> | undefined;
  do {
    const r = await ddb().send(new ScanCommand({
      TableName: TABLE, ExclusiveStartKey: start,
      FilterExpression: "begins_with(PK, :b) AND begins_with(SK, :p) AND attribute_exists(photos) AND attribute_not_exists(thumb)",
      ExpressionAttributeValues: { ":b": "BOARD#", ":p": "POST#" }, ProjectionExpression: "PK, SK, body, photos",
    }));
    for (const it of (r.Items ?? []) as { PK: string; SK: string; body?: string; photos?: Record<string, Photo> }[]) {
      const t = firstPhoto(it.body ?? "", it.photos);
      if (t) await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: it.PK, SK: it.SK }, UpdateExpression: "SET thumb = :t", ExpressionAttributeValues: { ":t": t } }));
    }
    start = r.LastEvaluatedKey;
  } while (start);
}
