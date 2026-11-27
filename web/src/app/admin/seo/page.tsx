import { SeoAdmin } from "@/components/admin/SeoAdmin";
import { currentUser } from "@/lib/auth/session";
import { allPostsAdmin } from "@/lib/admin";
import { DESC_MAX, getSeo, TITLE_MAX } from "@/lib/seo";
import { SITE_URL } from "@/site";
import { getSite } from "@/lib/brand";

export const metadata = { title: "SEO" };

// 검색엔진 소유 확인, 사이트 기본값, 점검 목록(글마다 고칠 곳)
export default async function AdminSeo() {
  const c = await currentUser();
  if (c?.user.grade !== "admin") return <><h1>SEO</h1><p className="lead">SEO 설정은 관리자만 바꿀 수 있어요.</p></>;
  const [seo, all] = await Promise.all([getSeo(), allPostsAdmin()]);
  const live = all.filter((p) => p.status === "published");
  const issues: { slug: string; title: string; what: string[] }[] = [];
  for (const p of live) {
    const what: string[] = [];
    const t = p.seoTitle || p.title, d = p.seoDescription || p.excerpt;
    if (t.length > TITLE_MAX) what.push(`제목이 길어요(${t.length}자)`);
    if (!d) what.push("요약이 없어요");
    else if (d.length > DESC_MAX) what.push(`설명이 길어요(${d.length}자)`);
    if (p.noindex) what.push("검색에 내보내지 않는 글");
    if (what.length) issues.push({ slug: p.slug, title: p.title, what });
  }
  const sv = await getSite();
  return (
    <>
      <h1>SEO</h1>
      <p className="lead">검색엔진에 사이트를 등록하고, 검색 결과와 공유 카드에 보일 기본 설명과 사진을 정해요. 아래 점검에서 글마다 고칠 곳을 알려 줘요.</p>
      <SeoAdmin init={seo} site={{ url: SITE_URL, name: sv.name, description: sv.description }} counts={{ posts: live.length }} issues={issues} />
    </>
  );
}
