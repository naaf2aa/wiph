import { getAds } from "@/lib/ads";

// 애드센스 판매자 확인 파일. 게시자 ID를 넣고 광고를 켜면 생긴다(검토 중에도 필요해서 켜기 전이라도 ID만 있으면 낸다).
export async function GET() {
  const a = await getAds().catch(() => ({}) as Awaited<ReturnType<typeof getAds>>);
  if (!a.client) return new Response("", { status: 404 });
  return new Response(`google.com, ${a.client.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n`, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
