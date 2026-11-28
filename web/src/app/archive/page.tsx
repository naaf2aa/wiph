import type { Metadata } from "next";
import Link from "next/link";
import { getCategories, getPosts } from "@/lib/db";
import { ym } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("public");
  return { title: t("nav.archive") };
}

export default async function ArchivePage() {
  const t = await getT("public");
  const z = await getZone();
  const cats = await getCategories();
  const archived = cats.filter((c) => c.archivedAt);
  const rows = await Promise.all(archived.map(async (c) => {
    const posts = await getPosts(c.id, cats);
    const dates = posts.map((p) => ym(z, p.publishedAt).replace("-", ".")).sort();
    return { c, n: posts.length, period: dates.length ? `${dates[0]} – ${dates[dates.length - 1]}` : t("archive.noPosts") };
  }));
  return (
    <>
      <div className="list-head">
        <div>
          <h1>{t("nav.archive")}</h1>
          <p>{t("archive.olderFinishedProjectsAnd")}</p>
        </div>
      </div>
      {rows.length ? (
        <div className="arch">
          {rows.map(({ c, n, period }) => (
            <Link key={c.id} href={`/category/${c.id}`}>
              <b>{c.name}</b>
              <span className="meta">{t("archive.posts", { period, n })}</span>
              <span className="ex">{c.parent ? `${cats.find((x) => x.id === c.parent)?.name} · ` : ""}{c.ex}</span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty"><span>{t("archive.noArchivedCategoriesYet")}</span></div>
      )}
    </>
  );
}
