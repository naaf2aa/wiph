import { NextResponse } from "next/server";
import { S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { REGION } from "@/lib/aws";
import { adminGuard, bad } from "@/lib/auth/guard";
import { exportBackup, restoreBackup, restoreKey } from "@/lib/backup";

// 백업 내려받기·복원(관리자만). 화면: 관리 > 백업
const s3 = new S3Client({ region: REGION });
const BUCKET = process.env.MEDIA_BUCKET ?? "";
const RESPONSE_MAX = 5_500_000; // Lambda 응답 한도(6MB)보다 작게
const RESTORE_MAX = 200 * 1024 * 1024;

/** 백업 파일(JSON, gzip 전송)을 내려준다. 너무 크면 S3에 남긴 파일 위치를 알려 준다. */
export async function GET() {
  const g = await adminGuard({ write: false, adminOnly: true }); if (g.err) return g.err;
  const { gz, key, name } = await exportBackup();
  if (gz.length > RESPONSE_MAX) return bad(`백업이 커서 화면으로 내려받을 수 없어요. 서버에 저장한 파일을 AWS CLI로 받아 주세요: aws s3 cp s3://${BUCKET}/${key} . (7일 보관)`, 413);
  return new NextResponse(new Uint8Array(gz), {
    headers: {
      "Content-Type": "application/json; charset=utf-8", "Content-Encoding": "gzip",
      "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store",
    },
  });
}

export async function POST(req: Request) {
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { action?: string; key?: string; size?: number };
  if (b.action === "upload") {
    const size = Number(b.size ?? 0);
    if (!(size > 0 && size <= RESTORE_MAX)) return bad("백업 파일은 200MB까지 올릴 수 있어요.");
    const key = restoreKey();
    const post = await createPresignedPost(s3, { Bucket: BUCKET, Key: key, Expires: 600, Conditions: [["content-length-range", 1, RESTORE_MAX], ["eq", "$Content-Type", "application/json"]], Fields: { "Content-Type": "application/json" } });
    return NextResponse.json({ key, url: post.url, fields: post.fields });
  }
  if (b.action === "restore") {
    try { return NextResponse.json(await restoreBackup(String(b.key ?? ""))); }
    catch (e) { return bad((e as Error).message || "복원하지 못했어요."); }
  }
  return bad("알 수 없는 요청이에요.");
}
