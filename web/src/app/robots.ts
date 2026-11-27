import type { MetadataRoute } from "next";
import { getSeo } from "@/lib/seo";
import { SITE_URL } from "@/site";

export const dynamic = "force-dynamic";

// 관리 > SEO에서 "사이트 전체를 검색에 내보내지 않기"를 켜면 모두 막는다(시험 중인 사이트)
export default async function robots(): Promise<MetadataRoute.Robots> {
  const seo = await getSeo().catch(() => ({ noindex: false }));
  if (seo.noindex) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/me", "/login", "/welcome", "/otp/", "/search", "/messages", "/notifications", "/subscribe"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
