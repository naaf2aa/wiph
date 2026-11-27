import { notFound } from "next/navigation";
import { Editor } from "@/components/admin/Editor";
import { getPostAny } from "@/lib/admin";
import { getCategories, isArchived } from "@/lib/db";
import { allSeries } from "@/lib/series";

export const metadata = { title: "글쓰기" };

const tomorrow = () => new Date(Date.now() + 86400000).toISOString();
const isFuture = (iso: string) => Date.parse(iso) > Date.now();
const suggestSlug = () => { const k = new Date(Date.now() + 9 * 3600000).toISOString(); return `post-${k.slice(0, 10).replace(/-/g, "")}-${k.slice(11, 16).replace(":", "")}`; };

export default async function AdminWrite({ searchParams }: PageProps<"/admin/write">) {
  const sp = await searchParams;
  const slug = typeof sp.slug === "string" ? sp.slug : "";
  const cats = await getCategories();
  const post = slug ? await getPostAny(slug) : null;
  if (slug && !post) notFound();
  const series = [...(await allSeries()).entries()].map(([name, l]) => ({ name, next: Math.max(...l.map((x) => x.no)) + 1 }));
  const options = cats.filter((c) => !isArchived(cats, c.id) || c.id === post?.category).map((c) => ({ value: c.id, label: `${c.parent ? `${cats.find((x) => x.id === c.parent)?.name} / ` : ""}${c.name}` }));
  return (
    <>
      <h1>{post ? "글 고치기" : "글쓰기"}</h1>
      <p className="lead">보이는 그대로 쓰거나(WYSIWYG) 마크다운으로 써요. 사진·영상·표는 본문의 + 메뉴로 넣고, 발행·예약·임시저장은 맨 아래에서 골라요.</p>
      <Editor
        key={slug || "new"}
        categories={options}
        topPages={[]}
        seriesList={series}
        init={post ? { mode: "post", isNew: false, slug: post.slug, title: post.title, body: post.body, excerpt: post.excerpt, seoTitle: post.seoTitle, seoDescription: post.seoDescription, noindex: post.noindex, series: post.series, seriesNo: post.seriesNo, category: post.category, status: post.status, publishedAt: post.publishedAt, obsidian: post.obsidian, photos: post.photos, cover: post.cover, files: post.files?.filter((f): f is typeof f & { key: string } => !!f.key), scheduled: isFuture(post.publishedAt), defaultWhen: isFuture(post.publishedAt) ? post.publishedAt : tomorrow() }
                   : { mode: "post", isNew: true, slug: suggestSlug(), title: "", body: "", category: options[0]?.value, defaultWhen: tomorrow() }}
      />
    </>
  );
}
