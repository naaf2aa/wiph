import { SeoAdmin } from "@/components/admin/SeoAdmin";
import { currentUser } from "@/lib/auth/session";
import { allPostsAdmin } from "@/lib/admin";
import { DESC_MAX, getSeo, TITLE_MAX } from "@/lib/seo";
import { SITE_URL } from "@/site";
import { getSite } from "@/lib/brand";
import { getT } from "@/i18n/server";

export const metadata = { title: "SEO" };

// 검색엔진 소유 확인, 사이트 기본값, 점검 목록(글마다 고칠 곳)
export default async function AdminSeo() {
  const tt = await getT("admin");
  const c = await currentUser();
  if (c?.user.grade !== "admin") return <><h1>SEO</h1><p className="lead">{tt("adminSeo.onlyAdminsCanChange")}</p></>;
  const [seo, all] = await Promise.all([getSeo(), allPostsAdmin()]);
  const live = all.filter((p) => p.status === "published");
  const issues: { slug: string; title: string; what: string[] }[] = [];
  for (const p of live) {
    const what: string[] = [];
    const t = p.seoTitle || p.title, d = p.seoDescription || p.excerpt;
    if (t.length > TITLE_MAX) what.push(tt("adminSeo.titleIsLongCharacters", { n: t.length }));
    if (!d) what.push(tt("adminSeo.noSummary"));
    else if (d.length > DESC_MAX) what.push(tt("adminSeo.descriptionIsLongCharacters", { n: d.length }));
    if (p.noindex) what.push(tt("adminSeo.hiddenFromSearchEngines"));
    if (what.length) issues.push({ slug: p.slug, title: p.title, what });
  }
  const sv = await getSite();
  return (
    <>
      <h1>SEO</h1>
      <p className="lead">{tt("adminSeo.registerTheSiteWith")}</p>
      <SeoAdmin init={seo} site={{ url: SITE_URL, name: sv.name, description: sv.description }} counts={{ posts: live.length }} issues={issues} />
    </>
  );
}
