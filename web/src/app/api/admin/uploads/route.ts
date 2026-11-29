import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, kickWorker, TABLE } from "@/lib/aws";
import { bad, fail } from "@/lib/auth/guard";
import { currentUser, requireStaff, sameOrigin } from "@/lib/auth/session";
import { canWrite, getBoard } from "@/lib/boards";
import { publicUploadUrl, REGION } from "@/lib/aws";
import { getT } from "@/i18n/server";

const s3 = new S3Client({ region: REGION });
const BUCKET = process.env.MEDIA_BUCKET ?? "";
const PHOTO_MAX = 80 * 1024 * 1024, FILE_MAX = 200 * 1024 * 1024, MEMBER_MAX = 20 * 1024 * 1024;
// HEIC(아이폰 기본)는 사진 Lambda가 libheif(wasm)로 풀어서 바꾼다.
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/tiff", "image/heic", "image/heif"];

// 파일 이름: 내려받을 때 보일 이름은 그대로 두고, 저장 경로에는 안전한 글자만
const safe = (n: string) => n.normalize("NFC").replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/_+/g, "_").slice(-100) || "file";

/** 누가 올리나: 운영진(관리 화면, 큰 한도) 또는 게시판에 글을 쓸 수 있고 첨부가 허용된 회원(한도 20MB) */
async function uploader(board: string | undefined) {
  const t = await getT("admin");
  if (!(await sameOrigin())) return { err: fail("err.badRequest", 403) };
  const staff = await requireStaff();
  if (staff) return { sub: staff.user.sub, staff: true };
  const c = await currentUser();
  const b = board ? await getBoard(board) : null;
  if (!c || !b || !b.files || !canWrite(c.user, b).ok) return { err: bad(t("apiAdminUploads.thisBoardDoesntAllow"), 403) };
  return { sub: c.user.sub, staff: false };
}

/** 올리기 준비: 브라우저가 S3에 바로 올릴 수 있는 서명된 양식을 준다(크기·형식 제한 포함, 10분 유효). */
export async function POST(req: Request) {
  const t = await getT("admin");
  const b = (await req.json().catch(() => ({}))) as { kind?: "photo" | "file"; name?: string; type?: string; size?: number; board?: string };
  const g = await uploader(b.board); if (g.err) return g.err;
  const PHOTO_LIMIT = g.staff ? PHOTO_MAX : MEMBER_MAX, FILE_LIMIT = g.staff ? FILE_MAX : MEMBER_MAX;
  const name = String(b.name ?? "");
  const size = Number(b.size ?? 0);
  const id = randomBytes(8).toString("hex");
  if (b.kind === "photo") {
    if (!PHOTO_TYPES.includes(String(b.type))) return bad(t("apiAdminUploads.onlyJpegPngWebp"));
    if (!size || size > PHOTO_LIMIT) return bad(t("apiAdminUploads.photosCanBeUp", { v: PHOTO_LIMIT / 1048576 }));
    const key = `originals/${id}/${safe(name)}`;
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `MEDIA#${id}`, SK: "META", status: "uploading", name, original: key, createdAt: new Date().toISOString(), by: g.sub } }));
    const post = await createPresignedPost(s3, { Bucket: BUCKET, Key: key, Expires: 600, Conditions: [["content-length-range", 1, PHOTO_LIMIT], ["eq", "$Content-Type", String(b.type)]], Fields: { "Content-Type": String(b.type) } });
    return NextResponse.json({ id, url: publicUploadUrl(post.url, BUCKET), fields: post.fields });
  }
  if (b.kind === "file") {
    if (!size || size > FILE_LIMIT) return bad(t("apiAdminUploads.filesCanBeUp", { v: FILE_LIMIT / 1048576 }));
    const key = `web/files/${id}/${safe(name)}`;
    const disp = `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;
    // 회원이 올리는 파일은 형식을 정해진 것만 받고, 그 밖은 내려받기 전용 형식으로 저장한다(HTML·SVG 같은 형식으로 저장되지 않게)
    const MEMBER_TYPES = ["application/pdf", "application/zip", "application/x-zip-compressed", "text/plain", "image/jpeg", "image/png", "image/webp", "image/gif"];
    const asked = String(b.type || "application/octet-stream");
    const type = g.staff || MEMBER_TYPES.includes(asked) ? asked : "application/octet-stream";
    const post = await createPresignedPost(s3, {
      Bucket: BUCKET, Key: key, Expires: 600,
      Conditions: [["content-length-range", 1, FILE_LIMIT], ["eq", "$Content-Type", type], ["eq", "$Content-Disposition", disp]],
      Fields: { "Content-Type": type, "Content-Disposition": disp },
    });
    // 공개 주소는 /files/<id>/<이름>(CloudFront가 web/를 붙여 찾는다)
    return NextResponse.json({ id, url: publicUploadUrl(post.url, BUCKET), fields: post.fields, key: key.replace(/^web\//, "") });
  }
  return bad(t("apiAdminUploads.unknownUploadType"));
}

/** 사진 변환 상태: uploading → ready(가로·세로·EXIF) 또는 failed */
export async function GET(req: Request) {
  const t = await getT("admin");
  const c = await currentUser();
  if (!c) return fail("err.needLogin", 401);
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[a-f0-9]{16}$/.test(id)) return fail("err.badRequest");
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `MEDIA#${id}`, SK: "META" } }));
  if (!r.Item || (r.Item.by !== c.user.sub && !(await requireStaff()))) return bad(t("apiAdminUploads.notFound"), 404);
  // 도커: S3 알림이 없으니 브라우저가 상태를 물을 때 작업 도우미에게 변환을 맡긴다(도우미가 원본이 다 올라왔는지 확인하고, 같은 사진은 한 번만 한다)
  if (r.Item.status === "uploading") await kickWorker("image", { key: r.Item.original });
  return NextResponse.json({ status: r.Item.status, w: r.Item.w, h: r.Item.h, exif: r.Item.exif ?? "", error: r.Item.error });
}
