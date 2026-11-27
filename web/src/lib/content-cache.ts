import "server-only";
import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { cache } from "react";
import { ddb, TABLE } from "./aws";

/* 콘텐츠 캐시. 모든 화면이 메뉴(카테고리·글 목록·페이지·게시판)를 그리느라 요청마다 DB를 여러 번 읽던 것을 줄인다.
   - 글·카테고리·메뉴·페이지·게시판을 바꾸면 SITE/VERSION 항목의 v를 1 올린다(bumpContent).
   - 요청마다 v를 한 번만 읽고(GetItem 1회), Lambda 인스턴스 메모리의 결과가 같은 v에서 만든 것이면 그대로 쓴다.
   - 그래서 고친 내용은 다음 요청부터 바로 보인다(시간 기반 캐시처럼 늦게 반영되지 않는다).
   - 공개 예약 글처럼 시각에 따라 달라지는 것은 캐시한 원본에서 읽을 때마다 거른다(db.ts).
   - 안전장치로 10분이 지난 결과는 버린다. */
const MAX_AGE = 10 * 60_000;
const mem = new Map<string, { v: number; at: number; data: Promise<unknown> }>();

export const contentVersion = cache(async (): Promise<number> => {
  if (!TABLE) return 0;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "VERSION" }, ProjectionExpression: "v" }));
  return Number(r.Item?.v ?? 0);
});

/** key로 캐시한다. 같은 요청 안에서 동시에 불려도 DB는 한 번만 읽는다. 결과 배열은 복사해서 준다. */
export async function memo<T>(key: string, load: () => Promise<T[]>): Promise<T[]> {
  if (!TABLE) return load();
  const v = await contentVersion();
  const hit = mem.get(key);
  if (hit && hit.v === v && Date.now() - hit.at < MAX_AGE) return [...((await hit.data) as T[])];
  const data = load();
  mem.set(key, { v, at: Date.now(), data });
  try { return [...(await data)]; } catch (e) { mem.delete(key); throw e; }
}

/** 글·카테고리·메뉴·페이지·게시판을 바꾼 뒤 부른다. */
export async function bumpContent(): Promise<void> {
  if (!TABLE) return;
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "VERSION" }, UpdateExpression: "ADD v :one", ExpressionAttributeValues: { ":one": 1 } }));
}
