import type { MetadataRoute } from "next";
import { getSite } from "@/lib/brand";

// 홈 화면에 추가(아이폰은 홈 화면에 추가해야 웹 푸시를 받을 수 있다). 이름·아이콘은 관리 > 사이트 값
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const s = await getSite();
  return { name: s.name, short_name: s.name, start_url: "/", display: "standalone", background_color: "#ffffff", theme_color: "#ffffff", icons: s.favicon ? [{ src: s.favicon, sizes: "640x640", type: "image/webp" }] : [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }] };
}
