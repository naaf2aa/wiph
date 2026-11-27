import { getSite } from "@/lib/brand";
import { siteSkin } from "@/skins/site";

// 기본 파비콘. 사이트 전용 스킨에 아이콘이 있으면 그것을, 없으면 사이트 이름 첫 글자를 둥근 네모에 담는다.
// 관리 > 사이트에서 파비콘 사진을 올리면 레이아웃이 그 사진을 대신 쓴다.
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function GET() {
  const s = await getSite();
  const body = siteSkin?.icon && s.skin === siteSkin.id ? siteSkin.icon
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>rect{fill:#1A1B1D}text{fill:#fff}@media (prefers-color-scheme:dark){rect{fill:#E8E9EA}text{fill:#121315}}</style><rect width="64" height="64" rx="14"/><text x="32" y="43" text-anchor="middle" font-family="-apple-system,'Apple SD Gothic Neo','Pretendard',system-ui,sans-serif" font-size="32" font-weight="700">${esc([...s.name.trim()][0] ?? "W")}</text></svg>`;
  return new Response(body, { headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=3600, s-maxage=86400" } });
}
