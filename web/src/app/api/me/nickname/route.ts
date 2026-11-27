import { NextResponse } from "next/server";
import { safeNext } from "@/lib/auth/safe-next";
import { getSession, sameOrigin, updateSession } from "@/lib/auth/session";
import { getUser, OTP_REQUIRED, setNick } from "@/lib/auth/users";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

// 닉네임 정하기(가입 마무리)와 바꾸기(30일에 한 번)
export async function POST(req: Request) {
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const s = await getSession();
  if (!s || (s.stage !== "nick" && s.stage !== "ok")) return bad("로그인이 필요해요.", 401);
  const u = await getUser(s.sub);
  if (!u) return bad("회원 정보를 찾지 못했어요.", 401);
  const body = (await req.json().catch(() => ({}))) as { nick?: string; agree?: boolean; next?: string };
  const nick = String(body.nick ?? "").trim();
  if (s.stage === "nick" && !body.agree) return bad("이용 규칙과 개인정보처리방침에 동의해 주세요.");
  if (s.stage === "ok" && u.nick && u.grade !== "admin" && u.nickChangedAt && Date.now() - Date.parse(u.nickChangedAt) < 30 * 86400000) {
    return bad("닉네임은 30일에 한 번 바꿀 수 있어요.");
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
