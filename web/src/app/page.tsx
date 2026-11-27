import type { Metadata } from "next";
import { HomeBlocks } from "@/components/HomeBlocks";
import { ListPage } from "@/components/ListPage";
import { getHome } from "@/lib/home";
import { RSS_TYPES } from "@/site";

export const metadata: Metadata = { alternates: { canonical: "/", types: RSS_TYPES } };

// 첫 화면: 관리 > 첫 화면에서 "블록 배치"를 고르면 블록, 아니면 블로그 최신 글
export default async function Home() {
  const home = await getHome().catch(() => ({ mode: "blog" as const, blocks: [] }));
  return home.mode === "blocks" && home.blocks.length ? <HomeBlocks blocks={home.blocks} /> : <ListPage category="latest" />;
}
