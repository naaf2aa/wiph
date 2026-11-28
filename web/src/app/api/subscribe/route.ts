import { NextResponse } from "next/server";
import { bad, fail } from "@/lib/auth/guard";
import { sameOrigin } from "@/lib/auth/session";
import { confirmSub, dropSub, EMAIL_RE, getMailSettings, requestSub, subByToken } from "@/lib/mail";
import { getT } from "@/i18n/server";

// 이메일 구독. POST {email}: 확인 메일 보내기 / {confirm}: 확인 / {unsub}: 해지.
// ?unsub=<열쇠> POST: 메일 앱의 "한 번 눌러 수신 거부"(RFC 8058, 다른 곳에서 오는 요청이라 출처 확인을 하지 않는다).
export async function POST(req: Request) {
  const t = await getT("public");
  const one = new URL(req.url).searchParams.get("unsub");
  if (one) { const s = await subByToken(one); if (s) await dropSub(s.id); return new NextResponse(null, { status: 200 }); }
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const b = (await req.json().catch(() => ({}))) as { email?: string; confirm?: string; unsub?: string; agree?: boolean };
  if (b.confirm) { const s = await subByToken(b.confirm); if (!s) return bad(t("apiSubscribe.theConfirmationLinkHas"), 404); await confirmSub(s); return NextResponse.json({ ok: true }); }
  if (b.unsub) { const s = await subByToken(b.unsub); if (s) await dropSub(s.id); return NextResponse.json({ ok: true }); }
  if (!(await getMailSettings()).on) return bad(t("apiSubscribe.emailSubscriptionsArentOpen"), 403);
  const email = String(b.email ?? "").trim();
  if (!EMAIL_RE.test(email)) return bad(t("apiSubscribe.pleaseCheckTheEmail"));
  if (!b.agree) return bad(t("apiSubscribe.pleaseAgreeToThe"));
  try {
    const r = await requestSub(email);
    if (r === "throttled") return bad(t("apiSubscribe.pleaseTryAgainShortly"), 429);
  } catch (e) { console.error("subscribe", (e as Error).name); return bad(t("apiSubscribe.couldntSendTheConfirmation"), 502); }
  return NextResponse.json({ ok: true });
}
