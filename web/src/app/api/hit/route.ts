import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { currentUser } from "@/lib/auth/session";
import { addHit, addRead, sourceOf } from "@/lib/stats";
import { SITE_HOST } from "@/site";

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|headless|lighthouse|curl|wget|python|go-http/i;
const PUBLIC = /^\/($|posts\/|category\/|board\/|archive$|notice\/|start$|search$|rss$|privacy$|[a-z0-9-]+(\/[a-z0-9-]+)?$)/;
const PRIVATE = /^\/(admin|api|me|login|welcome|otp|notifications|messages|subscribe)(\/|$)/;

// 조회 수 세기. 화면이 바뀔 때마다 브라우저가 보낸다. 운영진 본인 방문과 봇은 세지 않는다.
export async function POST(req: Request) {
  const h = await headers();
  if (BOT.test(h.get("user-agent") ?? "")) return new NextResponse(null, { status: 204 });
  const b = (await req.json().catch(() => ({}))) as { p?: string; r?: string; read?: number };
  const path = String(b.p ?? "").split(/[?#]/)[0].slice(0, 200);
  if (!PUBLIC.test(path) || PRIVATE.test(path)) return new NextResponse(null, { status: 204 });
  const c = h.get("cookie")?.includes("dv_sess=") ? await currentUser().catch(() => null) : null;
  if (c && (c.user.grade === "admin" || c.user.grade === "staff")) return new NextResponse(null, { status: 204 });
  const self = SITE_HOST;
  const src = b.r === "internal" ? null : sourceOf(String(b.r ?? "").slice(0, 300), self);
  let page: string;
  try { page = decodeURIComponent(path); } catch { return new NextResponse(null, { status: 204 }); } // 깨진 %인코딩은 버린다
  if (b.read) { if (/^\/(posts\/|board\/[^/]+\/\d+$)/.test(page)) await addRead(page).catch((e) => console.error("read", e)); return new NextResponse(null, { status: 204 }); }
  await addHit(page, src).catch((e) => console.error("hit", e));
  return new NextResponse(null, { status: 204 });
}
