import type { Metadata } from "next";
import { CopyFeed } from "@/components/CopyFeed";
import { getBoards } from "@/lib/boards";
import { getCategories, isArchived } from "@/lib/db";
import { SITE_URL } from "@/site";

export const metadata: Metadata = { title: "RSS 피드" };
const SITE = SITE_URL;

export default async function RssPage() {
  const [cats, boards] = await Promise.all([getCategories(), getBoards()]);
  const feeds: [string, string, string][] = [
    ["블로그 전체", "/rss.xml", "최신 글 20개. 아카이브된 카테고리는 빠져요."],
    ...cats.filter((c) => !c.parent && !isArchived(cats, c.id)).map((c) => [`카테고리 · ${c.name}`, `/category/${c.id}/rss.xml`, "하위 카테고리 글도 포함해요."] as [string, string, string]),
    ...boards.map((b) => [`게시판 · ${b.name}`, `/board/${b.id}/rss.xml`, "비밀글, 공개 전 글, 사라진 글은 빠져요."] as [string, string, string]),
  ];
  return (
    <div className="admin">
      <h1>RSS 피드</h1>
      <p>블로그와 게시판의 새 글을 RSS 리더로 받아볼 수 있어요. 페이지(장비 등)는 피드에 넣지 않아요.</p>
      <div className="feeds">
        {feeds.map(([t, u, d]) => (
          <div key={u}><b>{t}</b><CopyFeed url={`${SITE}${u}`} /><code>{SITE.replace(/^https:\/\//, "")}{u}</code><span className="hint" style={{ gridColumn: 1 }}>{d}</span></div>
        ))}
      </div>
    </div>
  );
}
