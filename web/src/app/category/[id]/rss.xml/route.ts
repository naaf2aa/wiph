import { getSite } from "@/lib/brand";
import { getCategories, getPosts } from "@/lib/db";
import { fillMedia, photoSrc } from "@/lib/media";
import { rss } from "@/lib/rss";
import { getT } from "@/i18n/server";

// 카테고리 최신 글 20개(하위 카테고리 포함)
export async function GET(_req: Request, ctx: RouteContext<"/category/[id]/rss.xml">) {
  const t = await getT("public");
  const { id } = await ctx.params;
  const cats = await getCategories();
  const c = cats.find((x) => x.id === id);
  if (!c) return new Response(t("categoryIdRssxml.noSuchCategory"), { status: 404 });
  const posts = (await getPosts(id, cats)).slice(0, 20);
  const sv = await getSite();
  return rss(`${c.name} · ${sv.name}`, `/category/${id}/rss.xml`, `${sv.name} ${c.name}`, posts.map((p) => ({
    title: p.title, url: `/posts/${p.slug}`, date: p.publishedAt, summary: p.excerpt, html: p.html ? fillMedia(p.html) : undefined, image: p.cover ? photoSrc(p.cover) : undefined,
  })));
}
