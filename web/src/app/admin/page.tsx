import Link from "next/link";
import { redirect } from "next/navigation";
import { needsSetup } from "@/lib/setup";
import { allPostsAdmin } from "@/lib/admin";
import { getCategories } from "@/lib/db";
import { fmtYmd } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("admin.posts") };
}

const nowMs = () => Date.now();
/** 글 상태: published(발행)·draft·scheduled */
function postState(p: { status: string; publishedAt: string }): "draft" | "scheduled" | "published" {
  return p.status === "draft" ? "draft" : Date.parse(p.publishedAt) > nowMs() ? "scheduled" : "published";
}

export default async function AdminPosts() {
  const t = await getT("admin");
  const z = await getZone();
  // 새로 설치한 빈 사이트는 설치 마법사부터
  if (await needsSetup()) redirect("/admin/setup");
  const [posts, cats] = await Promise.all([allPostsAdmin(), getCategories()]);
  const label = (p: { status: string; publishedAt: string }) => { const st = postState(p); return st === "scheduled" ? t("postState.scheduled", { date: fmtYmd(p.publishedAt, z) }) : t(`postState.${st}`); };
  return (
    <>
      <h1>{t("admin.postList")}</h1>
      <p className="lead">{t("admin.showsEverythingIncludingDrafts")}</p>
      <section className="admin-box">
      <div className="box-head"><h2>{t("admin.posts2", { n: posts.length })}</h2><Link className="btn solid" href="/admin/write">{t("admin.writeANewPost")}</Link></div>
      <div className="atable-wrap"><table className="atable">
        <thead><tr><th>{t("admin.title")}</th><th>{t("adminMenu.category")}</th><th>{t("admin.status")}</th><th className="r">{t("admin.date")}</th><th className="r"><span hidden>{t("admin.view")}</span></th></tr></thead>
        <tbody>
          {posts.map((p) => (
            <tr key={p.slug}>
              <td><Link href={`/admin/write?slug=${p.slug}`}><b>{p.title}</b></Link></td>
              <td className="muted">{cats.find((c) => c.id === p.category)?.name ?? p.category}</td>
              <td><span className={`state${postState(p) === "published" ? "" : " arch"}`}>{label(p)}</span></td>
              <td className="r muted num">{fmtYmd(p.publishedAt, z)}</td>
              <td className="r">{postState(p) === "published" && <Link className="tool-link" href={`/posts/${p.slug}`}>{t("admin.view")}</Link>}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      </section>
    </>
  );
}
