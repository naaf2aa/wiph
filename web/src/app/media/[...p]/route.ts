import { serveObject } from "@/lib/serve-object";

/** 도커 설치에서만 쓴다(AWS는 CloudFront가 이 경로를 S3로 보낸다) */
export async function GET(req: Request, ctx: { params: Promise<{ p: string[] }> }) {
  return serveObject(req, "media", (await ctx.params).p);
}
export const HEAD = GET;
