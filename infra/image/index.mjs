// 사진 원본(originals/<id>/<파일>)이 올라오면 웹용 사진을 만든다.
// - EXIF 방향대로 돌리고, 위치 정보(GPS)를 포함한 메타데이터는 모두 지운다(sharp 기본: 메타데이터를 쓰지 않음).
// - 카메라·렌즈·조리개·셔터·ISO만 읽어 DB에 남긴다(사진마다 보일지 말지는 글쓰기에서 정한다).
// - 결과: web/media/<id>/{2560,1280,640}.webp, og.jpg(1200×630), DynamoDB MEDIA#<id>(status=ready, w, h, exif)
import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import sharp from "sharp";
import exifr from "exifr";
import decodeHeic from "heic-decode";

// HEIC/HEIF: 파일 앞부분 ftyp 상자의 브랜드로 알아본다(sharp 기본 빌드는 HEVC를 못 읽는다)
const isHeic = (buf) => buf.length > 12 && buf.toString("ascii", 4, 8) === "ftyp" && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(buf.toString("ascii", 8, 12));

const s3 = new S3Client({});
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE = process.env.TABLE_NAME;
const SIZES = [2560, 1280, 640];

const fmtShutter = (t) => (!t ? "" : t >= 1 ? `${Math.round(t * 10) / 10}s` : `1/${Math.round(1 / t)}s`);
function exifLine(x) {
  if (!x) return "";
  const camera = (x.Model || "").replace(/^(FUJIFILM|Canon|NIKON CORPORATION|SONY|OLYMPUS.*?|Apple)\s+/i, "").trim();
  const parts = [
    camera,
    x.FocalLength ? `${Math.round(x.FocalLength)}mm` : "",
    x.FNumber ? `f/${Math.round(x.FNumber * 10) / 10}` : "",
    fmtShutter(x.ExposureTime),
    x.ISO ? `ISO ${x.ISO}` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

async function setMedia(id, fields) {
  const ks = Object.keys(fields);
  await ddb.send(new UpdateCommand({
    TableName: TABLE, Key: { PK: `MEDIA#${id}`, SK: "META" },
    UpdateExpression: `SET ${ks.map((k, i) => `#k${i} = :v${i}`).join(", ")}`,
    ExpressionAttributeNames: Object.fromEntries(ks.map((k, i) => [`#k${i}`, k])),
    ExpressionAttributeValues: Object.fromEntries(ks.map((k, i) => [`:v${i}`, fields[k]])),
  }));
}

export async function handler(event) {
  for (const rec of event.Records ?? []) {
    const bucket = rec.s3.bucket.name;
    const key = decodeURIComponent(rec.s3.object.key.replace(/\+/g, " "));
    const m = key.match(/^originals\/([a-z0-9]+)\//);
    if (!m) continue;
    const id = m[1];
    try {
      const obj = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      const buf = Buffer.from(await obj.Body.transformToByteArray());
      const exif = await exifr.parse(buf, ["Model", "LensModel", "FocalLength", "FNumber", "ExposureTime", "ISO"]).catch(() => null);
      // HEIC는 libheif가 회전까지 적용한 픽셀로 풀어 준다(그래서 rotate()는 아무 일도 안 한다)
      let input = buf, raw;
      if (isHeic(buf)) { const d = await decodeHeic({ buffer: buf }); input = Buffer.from(d.data); raw = { width: d.width, height: d.height, channels: 4 }; }
      const base = sharp(input, { failOn: "none", limitInputPixels: 120_000_000, ...(raw ? { raw } : {}) }).rotate();
      const meta = await base.clone().metadata();
      // rotate() 뒤의 실제 가로세로(90도 회전이면 뒤바뀜)
      const swap = (meta.orientation ?? 1) >= 5;
      const W = swap ? meta.height : meta.width, H = swap ? meta.width : meta.height;
      for (const size of SIZES) {
        const out = await base.clone().resize({ width: size, height: size, fit: "inside", withoutEnlargement: true }).webp({ quality: size >= 2560 ? 82 : 78, effort: 4 }).toBuffer();
        await s3.send(new PutObjectCommand({ Bucket: bucket, Key: `web/media/${id}/${size}.webp`, Body: out, ContentType: "image/webp", CacheControl: "public, max-age=31536000, immutable" }));
      }
      // 공유 미리보기용 1200×630 JPEG(공유 이미지 만들 때 배경으로 쓴다. WebP는 지원 안 됨)
      const og = await base.clone().resize({ width: 1200, height: 630, fit: "cover", position: "attention" }).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: `web/media/${id}/og.jpg`, Body: og, ContentType: "image/jpeg", CacheControl: "public, max-age=31536000, immutable" }));
      await setMedia(id, { status: "ready", w: W, h: H, exif: exifLine(exif), lens: exif?.LensModel ?? "", readyAt: new Date().toISOString() });
    } catch (e) {
      console.error("image failed", key, e);
      await setMedia(id, { status: "failed", error: String(e?.message ?? e).slice(0, 300) }).catch(() => {});
    }
  }
}
