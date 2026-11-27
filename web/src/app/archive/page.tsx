import type { Metadata } from "next";
import Link from "next/link";
import { getCategories, getPosts } from "@/lib/db";
import { kstDate } from "@/lib/sun";

export const metadata: Metadata = { title: "아카이브" };

export default async function ArchivePage() {
  const cats = await getCategories();
  const archived = cats.filter((c) => c.archivedAt);
  const rows = await Promise.all(archived.map(async (c) => {
    const posts = await getPosts(c.id, cats);
    const dates = posts.map((p) => kstDate(p.publishedAt).slice(0, 7)).sort();
    return { c, n: posts.length, period: dates.length ? `${dates[0]} – ${dates[dates.length - 1]}` : "글 없음" };
  }));
  return (
    <>
      <div className="list-head">
        <div>
          <h1>아카이브</h1>
          <p>끝난 지 오래된 프로젝트와 사진 모음을 보관해요. 여기 있는 글은 최신 글 목록에 나오지 않아요.</p>
        </div>
      </div>
      {rows.length ? (
        <div className="arch">
          {rows.map(({ c, n, period }) => (
            <Link key={c.id} href={`/category/${c.id}`}>
              <b>{c.name}</b>
              <span className="meta">{period} · 글 {n}개</span>
              <span className="ex">{c.parent ? `${cats.find((x) => x.id === c.parent)?.name} · ` : ""}{c.ex}</span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty"><span>아직 보관한 카테고리가 없어요.</span></div>
      )}
    </>
  );
}
