import type { Metadata } from "next";
import { CopyFeed } from "@/components/CopyFeed";
import { getBoards } from "@/lib/boards";
import { getCategories, isArchived } from "@/lib/db";
import { SITE_URL } from "@/site";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("public");
  return { title: t("rss.rssFeeds") };
}
const SITE = SITE_URL;

export default async function RssPage() {
  const t = await getT("public");
  const [cats, boards] = await Promise.all([getCategories(), getBoards()]);
  const feeds: [string, string, string][] = [
    [t("rss.wholeBlog"), "/rss.xml", t("rss.theLatest20Posts")],
    ...cats.filter((c) => !c.parent && !isArchived(cats, c.id)).map((c) => [t("rss.category", { name: c.name }), `/category/${c.id}/rss.xml`, t("rss.includesPostsInSubcategories")] as [string, string, string]),
    ...boards.map((b) => [t("rss.board", { name: b.name }), `/board/${b.id}/rss.xml`, t("rss.privateUnpublishedAndDisappeared")] as [string, string, string]),
  ];
  return (
    <div className="admin">
      <h1>{t("rss.rssFeeds")}</h1>
      <p>{t("rss.getNewBlogAnd")}</p>
      <div className="feeds">
        {feeds.map(([t, u, d]) => (
          <div key={u}><b>{t}</b><CopyFeed url={`${SITE}${u}`} /><code>{SITE.replace(/^https:\/\//, "")}{u}</code><span className="hint" style={{ gridColumn: 1 }}>{d}</span></div>
        ))}
      </div>
    </div>
  );
}
