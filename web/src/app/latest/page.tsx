import type { Metadata } from "next";
import { ListPage } from "@/components/ListPage";
import { RSS_TYPES } from "@/site";

export const metadata: Metadata = { title: "최신 글", alternates: { canonical: "/latest", types: RSS_TYPES } };

// 블로그 최신 글 전체(첫 화면을 블록으로 꾸몄을 때 메뉴의 "최신 글")
export default function Latest() {
  return <ListPage category="latest" home={false} />;
}
