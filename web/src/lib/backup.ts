import "server-only";
import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { BatchWriteCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { site } from "@/site";
import { ddb, REGION, TABLE } from "./aws";
import { bumpContent } from "./content-cache";
import { renderMarkdown } from "./markdown";
import { getT } from "@/i18n/server";

/* 백업: 콘텐츠(글·댓글·카테고리·메뉴·페이지·게시판·공지·사진 정보·설정)를 JSON 하나로 내보내고 되돌린다.
   회원·세션·OTP·닉네임·알림·신고·통계는 넣지 않는다(개인정보이거나 다른 설치에서 쓸 수 없는 값).
   사진 파일 자체는 S3에 있으므로 다른 계정으로 옮길 때는 사진 버킷을 따로 복사한다(docs/install.md). */
export const BACKUP_FORMAT = "blog-backup";
const s3 = new S3Client({ region: REGION });
const BUCKET = process.env.MEDIA_BUCKET ?? "";
type Item = Record<string, unknown> & { PK: string; SK: string };

/** 백업에 넣는 항목인지(키로 판단). 복원할 때도 같은 규칙으로 거른다. */
export function inBackup(pk: string, sk: string): boolean {
  if (pk === "SITE") return sk === "MENU" || sk === "SETTINGS" || sk === "BRAND";
  return ["POST#", "CAT#", "PAGE#", "BOARD#", "BPOST#", "NOTICE#", "MEDIA#"].some((p) => pk.startsWith(p));
}

export type Backup = { format: string; version: 1; exportedAt: string; site: { name: string; domain: string }; count: number; items: Item[] };

export async function buildBackup(): Promise<Backup> {
  const items: Item[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const r = await ddb().send(new ScanCommand({ TableName: TABLE, ExclusiveStartKey: start }));
    for (const i of (r.Items ?? []) as Item[]) if (inBackup(String(i.PK), String(i.SK))) items.push(i);
    start = r.LastEvaluatedKey;
  } while (start);
  items.sort((a, b) => (a.PK + a.SK).localeCompare(b.PK + b.SK));
  return { format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), site: { name: site.name, domain: site.domain }, count: items.length, items };
}

/** 백업 파일을 S3 backup/export/에도 남긴다(7일 보관). 돌려주는 값은 gzip한 본문과 S3 키. */
export async function exportBackup(): Promise<{ gz: Buffer; key: string; name: string; count: number }> {
  const b = await buildBackup();
  const stamp = b.exportedAt.slice(0, 16).replace(/[-:T]/g, "");
  const name = `${site.infra.name}-backup-${stamp}.json`;
  const key = `backup/export/${stamp}-${randomBytes(4).toString("hex")}.json.gz`;
  const gz = gzipSync(JSON.stringify(b));
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: gz, ContentType: "application/json", ContentEncoding: "gzip" }));
  return { gz, key, name, count: b.count };
}

/** 복원 파일을 올릴 S3 키(관리자가 브라우저에서 바로 올린다) */
export const restoreKey = () => `backup/restore/${Date.now()}-${randomBytes(6).toString("hex")}.json`;

/** 복원: 백업의 항목을 덮어써 넣는다(백업에 없는 기존 항목은 지우지 않는다). */
export async function restoreBackup(key: string): Promise<{ written: number; skipped: number }> {
  const t = await getT("public");
  if (!/^backup\/restore\/\d+-[0-9a-f]{12}\.json$/.test(key)) throw new Error(t("backup.invalidFile"));
  const obj = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  let b: Partial<Backup>;
  try { b = JSON.parse(await obj.Body!.transformToString("utf-8")); } catch { throw new Error(t("backup.thisIsntAJson")); }
  finally { await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key })).catch(() => {}); }
  if (b.format !== BACKUP_FORMAT || b.version !== 1 || !Array.isArray(b.items)) throw new Error(t("backup.thisIsntABackup"));
  const ok = b.items.filter((i): i is Item => !!i && typeof i.PK === "string" && typeof i.SK === "string" && inBackup(i.PK, i.SK));
  // 본문 HTML은 파일에 든 값을 믿지 않고 마크다운에서 다시 만든다(정화 포함). 워드프레스에서 옮긴 글도 여기서 HTML이 생긴다.
  for (const i of ok) {
    const meta = (i.PK.startsWith("POST#") || i.PK.startsWith("PAGE#")) && i.SK === "META";
    if (typeof i.body === "string" && (meta || "html" in i)) i.html = await renderMarkdown(i.body, (i.photos ?? {}) as never);
  }
  for (let i = 0; i < ok.length; i += 25) {
    let req: Record<string, unknown[]> | undefined = { [TABLE]: ok.slice(i, i + 25).map((Item) => ({ PutRequest: { Item } })) };
    for (let tries = 0; req && Object.keys(req).length; tries++) {
      if (tries >= 6) throw new Error(t("backup.savingWasThrottledAnd"));
      const r = await ddb().send(new BatchWriteCommand({ RequestItems: req as never }));
      req = r.UnprocessedItems as Record<string, unknown[]> | undefined;
      if (req && Object.keys(req).length) await new Promise((res) => setTimeout(res, 200 * (tries + 1)));
    }
  }
  await bumpContent();
  return { written: ok.length, skipped: b.items.length - ok.length };
}
