import { NextResponse } from "next/server";
import { PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "@/lib/aws";

/* 사용량 받기(제작자 사이트에서만 의미가 있다). 다른 설치들이 설치 사실·익명 집계를 보낸다.
   TELEM#<설치 번호> / META 에 마지막 값을, TELEM#<설치 번호> / EV#<시각> 에 기록을 남긴다(1년 뒤 자동 삭제). 관리 > 통계에서 본다. */
const ID = /^[0-9a-f]{24}$/;
const clip = (v: unknown, n: number) => String(v ?? "").slice(0, n);

export async function POST(req: Request) {
  if (!TABLE) return new NextResponse(null, { status: 204 });
  const text = await req.text();
  if (text.length > 4000) return new NextResponse(null, { status: 413 });
  let b: Record<string, unknown>;
  try { b = JSON.parse(text); } catch { return new NextResponse(null, { status: 400 }); }
  const installId = String(b.installId ?? "");
  if (!ID.test(installId) || (b.event !== "install" && b.event !== "usage")) return new NextResponse(null, { status: 400 });
  const counts = Object.fromEntries(Object.entries((b.counts ?? {}) as Record<string, unknown>).slice(0, 20).map(([k, v]) => [clip(k, 32), Math.max(0, Math.min(1e9, Math.round(Number(v) || 0)))]));
  const now = new Date().toISOString();
  const rec = { event: String(b.event), version: clip(b.version, 20), domain: clip(b.domain, 120).toLowerCase(), siteType: clip(b.siteType, 20), counts };
  await ddb().send(new UpdateCommand({
    TableName: TABLE, Key: { PK: `TELEM#${installId}`, SK: "META" },
    UpdateExpression: "SET #v = :v, #d = :d, siteType = :t, counts = :c, lastAt = :n, GSI1PK = :g, GSI1SK = :n, firstAt = if_not_exists(firstAt, :n) ADD pings :one",
    ExpressionAttributeNames: { "#v": "version", "#d": "domain" },
    ExpressionAttributeValues: { ":v": rec.version, ":d": rec.domain, ":t": rec.siteType, ":c": counts, ":n": now, ":g": "TELEM", ":one": 1 },
  }));
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `TELEM#${installId}`, SK: `EV#${now}`, ...rec, ttl: Math.floor(Date.now() / 1000) + 365 * 86400 } }));
  return new NextResponse(null, { status: 204 });
}
