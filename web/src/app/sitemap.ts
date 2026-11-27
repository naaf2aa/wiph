import type { MetadataRoute } from "next";
import { getBoards } from "@/lib/boards";
import { boardRules, catRules } from "@/lib/access";
import { getCategories, getPages, getPosts } from "@/lib/db";
import { getSeo } from "@/lib/seo";
import { SITE_URL } from "@/site";

const SITE = SITE_URL;
export const dynamic = "force-dynamic";

// 검색 엔진용 주소 목록: 블로그 글(아카이브 포함), 카테고리, 페이지, 게시판 첫 화면
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [cats, pages, boards, seo] = await Promise.all([getCategories(), getPages(), getBoards(), getSeo()]);
  if (seo.noindex) return [];
  // 검색에 내보내지 않기로 한 글은 뺀다
  const posts = (await Promise.all(cats.filter((c) => !c.parent).map((c) => getPosts(c.id, cats)))).flat().filter((p) => !p.noindex && catRules(p.category, cats).read === "all");
  return [
    { url: `${SITE}/`, changeFrequency: "daily", priority: 1 },
    ...cats.map((c) => ({ url: `${SITE}/category/${c.id}`, changeFrequency: "weekly" as const, priority: 0.6 })),
    ...posts.map((p) => ({ url: `${SITE}/posts/${p.slug}`, lastModified: p.updatedAt, changeFrequency: "monthly" as const, priority: 0.8 })),
    ...pages.map((p) => ({ url: `${SITE}/${p.parent ? `${p.parent}/` : ""}${p.id}`, lastModified: p.updatedAt, changeFrequency: "monthly" as const, priority: 0.5 })),
    ...boards.filter((b) => boardRules(b).read === "all").map((b) => ({ url: `${SITE}/board/${b.id}`, changeFrequency: "daily" as const, priority: 0.5 })),
  ];
}
