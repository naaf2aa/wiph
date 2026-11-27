import { NextResponse } from "next/server";
import { enableOtp } from "@/lib/auth/otp";
import { getSession, sameOrigin, updateSession } from "@/lib/auth/session";
import { getUser } from "@/lib/auth/users";

// OTP 설정 마치기: 앱의 6자리를 확인하고 복구 코드를 돌려준다(이때 한 번만 보여 준다).
export async function POST(req: Request) {
  if (!(await sameOrigin())) return NextResponse.json({ error: "잘못된 요청이에요." }, { status: 403 });
  const s = await getSession();
  if (!s || s.stage !== "ok") return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  const u = await getUser(s.sub);
  if (!u) return NextResponse.json({ error: "회원 정보를 찾지 못했어요." }, { status: 401 });
  const { code } = (await req.json().catch(() => ({}))) as { code?: string };
  if (!/^\d{6}$/.test(String(code ?? ""))) return NextResponse.json({ error: "앱에 뜬 6자리 숫자를 넣어 주세요." }, { status: 400 });
  const codes = await enableOtp(u, String(code));
  if (!codes) return NextResponse.json({ error: "숫자가 맞지 않아요. 앱에 새로 뜬 숫자를 넣어 주세요. 휴대폰 시간이 자동으로 맞춰져 있는지도 확인해 주세요." }, { status: 400 });
  await updateSession(s.id, { otpVerified: true });
  return NextResponse.json({ ok: true, codes });
}
