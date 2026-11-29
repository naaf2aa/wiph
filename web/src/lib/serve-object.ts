import "server-only";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { DOCKER, REGION } from "./aws";

/* 도커 설치: /media/*, /files/* 를 저장소의 web/ 아래에서 내보낸다(AWS는 CloudFront가 S3에서 바로 준다. 이 경로는 서버까지 오지 않는다).
   web/ 밖(originals/ 사진 원본, backup/, skins/)은 이 길로 절대 나가지 않는다. */
let s3: S3Client | null = null;
const BUCKET = process.env.MEDIA_BUCKET ?? "";

export async function serveObject(req: Request, prefix: "media" | "files", parts: string[]): Promise<Response> {
  if (!DOCKER || !BUCKET) return new Response("Not found", { status: 404 });
  if (!parts.length || parts.some((p) => !p || p === "." || p === ".." || p.includes("/") || p.includes("\\"))) return new Response("Not found", { status: 404 });
  s3 ??= new S3Client({ region: REGION });
  const range = req.headers.get("range") ?? undefined;
  try {
    const o = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: `web/${prefix}/${parts.join("/")}`, Range: range, IfNoneMatch: req.headers.get("if-none-match") ?? undefined }));
    const h = new Headers();
    const set = (k: string, v: string | number | undefined) => { if (v !== undefined && v !== "") h.set(k, String(v)); };
    set("content-type", o.ContentType ?? "application/octet-stream");
    set("content-length", o.ContentLength);
    set("cache-control", o.CacheControl ?? "public, max-age=86400");
    set("content-disposition", o.ContentDisposition);
    set("etag", o.ETag);
    set("last-modified", o.LastModified?.toUTCString());
    set("content-range", o.ContentRange);
    h.set("accept-ranges", "bytes");
    h.set("x-content-type-options", "nosniff");
    return new Response(o.Body?.transformToWebStream() ?? null, { status: o.ContentRange ? 206 : 200, headers: h });
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 304) return new Response(null, { status: 304 });
    if (status === 416) return new Response(null, { status: 416 });
    return new Response("Not found", { status: 404 });
  }
}
