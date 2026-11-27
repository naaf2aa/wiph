import "server-only";
import { allPostsAdmin } from "./admin";
import { memo } from "./content-cache";
import type { Post } from "./types";

/* 연재 묶기: 글의 series(이름)가 같은 글끼리. 순서는 seriesNo, 같으면 발행 순 */
export type SeriesItem = { slug: string; title: string; no: number; publishedAt: string; status: Post["status"] };
const order = (a: SeriesItem, b: SeriesItem) => a.no - b.no || a.publishedAt.localeCompare(b.publishedAt);

/** 연재 이름별 글(관리 화면·AI로 작성용: 임시 글 포함) */
export async function allSeries(): Promise<Map<string, SeriesItem[]>> {
  const m = new Map<string, SeriesItem[]>();
  for (const p of await allPostsAdmin()) {
    if (!p.series) continue;
    const l = m.get(p.series) ?? [];
    l.push({ slug: p.slug, title: p.title, no: p.seriesNo ?? 1, publishedAt: p.publishedAt, status: p.status });
    m.set(p.series, l);
  }
  for (const l of m.values()) l.sort(order);
  return m;
}

/** 글 화면에 보일 같은 연재의 공개된 글. 글이 바뀔 때까지(콘텐츠 버전) 캐시한다 */
export async function seriesOf(name: string, now = Date.now()): Promise<SeriesItem[]> {
  const rows = await memo("series", async () => [...(await allSeries()).entries()].map(([n, items]) => ({ n, items })));
  return (rows.find((r) => r.n === name)?.items ?? []).filter((x) => x.status === "published" && Date.parse(x.publishedAt) <= now);
}
