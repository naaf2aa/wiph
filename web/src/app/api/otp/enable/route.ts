import { NextResponse } from "next/server";
import { enableOtp } from "@/lib/auth/otp";
import { getSession, sameOrigin, updateSession } from "@/lib/auth/session";
import { getUser } from "@/lib/auth/users";
import { fail } from "@/lib/auth/guard";

// OTP 설정 마치기: 앱의 6자리를 확인하고 복구 코드를 돌려준다(이때 한 번만 보여 준다).
export async function POST(req: Request) {
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const s = await getSession();
  if (!s || s.stage !== "ok") return fail("err.needLogin", 401);
  const u = await getUser(s.sub);
  if (!u) return fail("err.noUser", 401);
  const { code } = (await req.json().catch(() => ({}))) as { code?: string };
  if (!/^\d{6}$/.test(String(code ?? ""))) return fail("err.otpNeedCode", 400);
  const codes = await enableOtp(u, String(code));
  if (!codes) return fail("err.otpWrongSetup", 400);
  await updateSession(s.id, { otpVerified: true });
  return NextResponse.json({ ok: true, codes });
}
