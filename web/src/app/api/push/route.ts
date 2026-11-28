import { NextResponse } from "next/server";
import { bad, fail } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { getSub, publicKey, removeSub, saveSub, subId } from "@/lib/push";
import { getT } from "@/i18n/server";

// 웹 푸시 구독. GET: 서버 공개 열쇠(+ 이 기기의 구독 상태). POST: 구독/설정/해지.
// 로그인한 회원이 구독하면 답글·언급 알림도 이 기기로 온다.
export async function GET(req: Request) {
  const ep = new URL(req.url).searchParams.get("endpoint");
  const s = ep ? await getSub(subId(ep)) : null;
  return NextResponse.json({ key: await publicKey(), sub: s ? { posts: s.posts, replies: s.replies, member: !!s.sub } : null });
}

export async function POST(req: Request) {
  const t = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const b = (await req.json().catch(() => ({}))) as { action?: string; sub?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }; endpoint?: string; posts?: boolean; replies?: boolean };
  if (b.action === "unsubscribe") {
    const ep = String(b.endpoint ?? "");
    if (ep) await removeSub(subId(ep));
    return NextResponse.json({ ok: true });
  }
  const ep = String(b.sub?.endpoint ?? ""), p256dh = String(b.sub?.keys?.p256dh ?? ""), auth = String(b.sub?.keys?.auth ?? "");
  if (!/^https:\/\/[^\s]{10,800}$/.test(ep) || !/^[\w-]{40,200}$/.test(p256dh) || !/^[\w-]{10,60}$/.test(auth)) return bad(t("apiPush.theNotificationSubscriptionIs"));
  const c = await currentUser().catch(() => null);
  const s = await saveSub({ endpoint: ep, p256dh, auth, ...(c?.user.nick ? { sub: c.user.sub } : {}), posts: b.posts !== false, replies: !!c?.user.nick && b.replies !== false });
  return NextResponse.json({ ok: true, posts: s.posts, replies: s.replies, member: !!s.sub });
}
