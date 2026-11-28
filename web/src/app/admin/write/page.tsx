import { notFound } from "next/navigation";
import { Editor } from "@/components/admin/Editor";
import { getPostAny } from "@/lib/admin";
import { getCategories, isArchived } from "@/lib/db";
import { allSeries } from "@/lib/series";
import { toLocalInput, type Zone } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminWrite.write") };
}

const tomorrow = () => new Date(Date.now() + 86400000).toISOString();
const isFuture = (iso: string) => Date.parse(iso) > Date.now();
const suggestSlug = (z: Zone) => { const k = toLocalInput(z, Date.now()); return `post-${k.slice(0, 10).replace(/-/g, "")}-${k.slice(11, 16).replace(":", "")}`; };

export default async function AdminWrite({ searchParams }: PageProps<"/admin/write">) {
  const t = await getT("admin");
  const z = await getZone();
  const sp = await searchParams;
  const slug = typeof sp.slug === "string" ? sp.slug : "";
  const cats = await getCategories();
  const post = slug ? await getPostAny(slug) : null;
  if (slug && !post) notFound();
  const series = [...(await allSeries()).entries()].map(([name, l]) => ({ name, next: Math.max(...l.map((x) => x.no)) + 1 }));
  const options = cats.filter((c) => !isArchived(cats, c.id) || c.id === post?.category).map((c) => ({ value: c.id, label: `${c.parent ? `${cats.find((x) => x.id === c.parent)?.name} / ` : ""}${c.name}` }));
  return (
    <>
      <h1>{post ? t("adminWrite.editPost") : t("adminWrite.write")}</h1>
      <p className="lead">{t("adminWrite.writeAsItWill")}</p>
      <Editor
        key={slug || "new"}
        categories={options}
        topPages={[]}
        seriesList={series}
        init={post ? { mode: "post", isNew: false, slug: post.slug, title: post.title, body: post.body, excerpt: post.excerpt, seoTitle: post.seoTitle, seoDescription: post.seoDescription, noindex: post.noindex, series: post.series, seriesNo: post.seriesNo, category: post.category, status: post.status, publishedAt: post.publishedAt, obsidian: post.obsidian, photos: post.photos, cover: post.cover, files: post.files?.filter((f): f is typeof f & { key: string } => !!f.key), scheduled: isFuture(post.publishedAt), defaultWhen: isFuture(post.publishedAt) ? post.publishedAt : tomorrow() }
                   : { mode: "post", isNew: true, slug: suggestSlug(z), title: "", body: "", category: options[0]?.value, defaultWhen: tomorrow() }}
      />
    </>
  );
}
