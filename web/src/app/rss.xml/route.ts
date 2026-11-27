import { getSite } from "@/lib/brand";
import { getCategories, getPosts } from "@/lib/db";
import { fillMedia, photoSrc } from "@/lib/media";
import { rss } from "@/lib/rss";
import { catRules } from "@/lib/access";

// 블로그 전체 최신 글 20개(아카이브 카테고리 제외)
export async function GET() {
  const cats = await getCategories();
  // 회원 전용 카테고리 글은 넣지 않는다(권한 탭)
  const posts = (await getPosts("latest", cats)).filter((p) => catRules(p.category, cats).read === "all").slice(0, 20);
  const sv = await getSite();
  return rss(sv.name, "/rss.xml", sv.description, posts.map((p) => ({
    title: p.title, url: `/posts/${p.slug}`, date: p.publishedAt, summary: p.excerpt, html: p.html ? fillMedia(p.html) : undefined, image: p.cover ? photoSrc(p.cover) : undefined,
  })));
}
