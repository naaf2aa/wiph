import { readAsset } from "@/lib/tskin";
import { getT } from "@/i18n/server";

// 템플릿 스킨의 style.css·그림·글꼴. 주소에 판(ver)이 들어 있어 오래 캐시한다.
// 스크립트가 실행되지 않게 CSP를 붙인다(SVG를 주소로 바로 열어도 스크립트는 막힌다).
export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const t = await getT("public");
  const [id, ver, ...rest] = (await ctx.params).path;
  const f = await readAsset(String(id), String(ver), rest.join("/"));
  if (!f) return new Response(t("skinAssetsPath.noSuchFile"), { status: 404 });
  return new Response(Buffer.from(f.body), {
    headers: {
      "content-type": f.type, "cache-control": "public, max-age=31536000, immutable",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
}
