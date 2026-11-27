import { NextResponse } from "next/server";
import { bad } from "@/lib/auth/guard";
import { sameOrigin } from "@/lib/auth/session";
import { confirmSub, dropSub, EMAIL_RE, getMailSettings, requestSub, subByToken } from "@/lib/mail";

// 이메일 구독. POST {email}: 확인 메일 보내기 / {confirm}: 확인 / {unsub}: 해지.
// ?unsub=<열쇠> POST: 메일 앱의 "한 번 눌러 수신 거부"(RFC 8058, 다른 곳에서 오는 요청이라 출처 확인을 하지 않는다).
export async function POST(req: Request) {
  const one = new URL(req.url).searchParams.get("unsub");
  if (one) { const s = await subByToken(one); if (s) await dropSub(s.id); return new NextResponse(null, { status: 200 }); }
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const b = (await req.json().catch(() => ({}))) as { email?: string; confirm?: string; unsub?: string; agree?: boolean };
  if (b.confirm) { const s = await subByToken(b.confirm); if (!s) return bad("확인 링크가 만료됐어요. 다시 구독해 주세요.", 404); await confirmSub(s); return NextResponse.json({ ok: true }); }
  if (b.unsub) { const s = await subByToken(b.unsub); if (s) await dropSub(s.id); return NextResponse.json({ ok: true }); }
  if (!(await getMailSettings()).on) return bad("지금은 이메일 구독을 받지 않아요.", 403);
  const email = String(b.email ?? "").trim();
  if (!EMAIL_RE.test(email)) return bad("메일 주소를 확인해 주세요.");
  if (!b.agree) return bad("메일 주소 수집·이용에 동의해 주세요.");
  try {
    const r = await requestSub(email);
    if (r === "throttled") return bad("조금 뒤에 다시 해 주세요. 확인 메일을 보낸 지 얼마 안 됐어요.", 429);
  } catch (e) { console.error("subscribe", (e as Error).name); return bad("확인 메일을 보내지 못했어요. 잠시 뒤 다시 해 주세요.", 502); }
  return NextResponse.json({ ok: true });
}
