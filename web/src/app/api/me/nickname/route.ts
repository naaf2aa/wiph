import { NextResponse } from "next/server";
import { safeNext } from "@/lib/auth/safe-next";
import { getSession, sameOrigin, updateSession } from "@/lib/auth/session";
import { getUser, OTP_REQUIRED, setNick } from "@/lib/auth/users";
import { fail } from "@/lib/auth/guard";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

// 닉네임 정하기(가입 마무리)와 바꾸기(30일에 한 번)
export async function POST(req: Request) {
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const s = await getSession();
  if (!s || (s.stage !== "nick" && s.stage !== "ok")) return fail("err.needLogin", 401);
  const u = await getUser(s.sub);
  if (!u) return fail("err.noUser", 401);
  const body = (await req.json().catch(() => ({}))) as { nick?: string; agree?: boolean; next?: string };
  const nick = String(body.nick ?? "").trim();
  if (s.stage === "nick" && !body.agree) return fail("err.mustAgree");
  if (s.stage === "ok" && u.nick && u.grade !== "admin" && u.nickChangedAt && Date.now() - Date.parse(u.nickChangedAt) < 30 * 86400000) {
    return fail("err.nickOnce30");
  }
  const problem = await setNick(u, nick);
  if (problem) return bad(problem);
  let next = safeNext(body.next);
  if (s.stage === "nick") {
    const stage = u.otp ? "otp" : "ok";
    await updateSession(s.id, { stage });
    if (stage === "otp") next = `/otp/verify?next=${encodeURIComponent(next)}`;
    else next = `/otp/setup?next=${encodeURIComponent(next)}${OTP_REQUIRED(u.grade) ? "" : "&welcome=1"}`;
  }
  return NextResponse.json({ ok: true, next });
}
