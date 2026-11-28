import { NextResponse } from "next/server";
import { verifyOtp } from "@/lib/auth/otp";
import { safeNext } from "@/lib/auth/safe-next";
import { getSession, sameOrigin, updateSession } from "@/lib/auth/session";
import { getUser, updateUser } from "@/lib/auth/users";
import { fail } from "@/lib/auth/guard";

const MAX_FAILS = 5, LOCK_MS = 10 * 60 * 1000;

// 로그인 2단계. 5번 틀리면 10분 동안 막는다. 횟수는 계정에 센다(다시 로그인해서 세션을 새로 만들어도 이어진다).
export async function POST(req: Request) {
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const s = await getSession();
  if (!s || s.stage !== "otp") return fail("err.loginAgain", 401);
  const u = await getUser(s.sub);
  if (!u) return fail("err.noUser", 401);
  const fails = u.otpFailAt && Date.now() - u.otpFailAt < LOCK_MS ? u.otpFails ?? 0 : 0;
  if (fails >= MAX_FAILS) return fail("err.otpLocked", 429);
  const body = (await req.json().catch(() => ({}))) as { code?: string; next?: string };
  const r = await verifyOtp(u, String(body.code ?? ""));
  if (!r) {
    await updateUser(u.sub, { otpFails: fails + 1, otpFailAt: Date.now() });
    const left = MAX_FAILS - fails - 1;
    return left > 0 ? fail("err.otpWrongLeft", 400, { n: left }) : fail("err.otpLockedShort", 400);
  }
  if (fails) await updateUser(u.sub, { otpFails: 0 });
  await updateSession(s.id, { stage: "ok", otpVerified: true });
  return NextResponse.json({ ok: true, next: safeNext(body.next), usedRecovery: r === "recovery", recoveryLeft: r === "recovery" ? (u.recovery?.length ?? 1) - 1 : undefined });
}
