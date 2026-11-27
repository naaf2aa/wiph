import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { getUser, OTP_GRACE_DAYS, OTP_REQUIRED, updateUser, type Grade, type User } from "@/lib/auth/users";

const kstPlus = (days: number) => new Date(Date.now() + 9 * 3600000 + days * 86400000).toISOString().slice(0, 10);

// 회원 등급(관리자만), 정지·차단(운영진도, 단 관리자·운영진은 관리자만), OTP 초기화(관리자만)
type Act = { action?: "grade" | "block" | "otpReset"; value?: string };
export async function POST(req: Request) {
  const g = await adminGuard(); if (g.err) return g.err;
  const me = g.c!.user;
  const b = (await req.json().catch(() => ({}))) as Act & { sub?: string; subs?: string[] };
  // 여러 명 한 번에(등급·정지). 한 명씩 같은 규칙으로 확인한다
  if (Array.isArray(b.subs)) {
    if (b.action === "otpReset") return bad("OTP 초기화는 한 명씩 해 주세요.");
    let done = 0; const failed: string[] = [];
    for (const sub of b.subs.slice(0, 200)) {
      const u = await getUser(String(sub));
      const r = u ? await apply(me, u, b) : "회원을 찾지 못했어요.";
      if (r) failed.push(u?.nick ?? String(sub)); else done++;
    }
    return NextResponse.json({ ok: true, done, failed });
  }
  const u = await getUser(String(b.sub ?? ""));
  if (!u) return bad("회원을 찾지 못했어요.", 404);
  const err = await apply(me, u, b);
  return err ? bad(err, 400) : NextResponse.json({ ok: true });
}

/** 한 명 바꾸기. 문제가 있으면 안내 문구, 없으면 null */
async function apply(me: User, u: User, b: Act): Promise<string | null> {
  if (u.grade === "admin") return "관리자 계정은 여기서 바꿀 수 없어요.";
  if (u.sub === me.sub) return "내 계정은 바꿀 수 없어요.";
  if (b.action === "grade") {
    if (me.grade !== "admin") return "등급은 관리자만 바꿀 수 있어요.";
    const v = b.value as Grade;
    if (!["staff", "member", "new"].includes(v)) return "등급이 올바르지 않아요.";
    const fields: Partial<User> = { grade: v };
    // 운영진이 되면 OTP가 필수다. 일반 회원으로 내려가면 기한을 새로 준다.
    if (!OTP_REQUIRED(v) && !u.otp) fields.otpDue = kstPlus(OTP_GRACE_DAYS);
    await updateUser(u.sub, fields);
  } else if (b.action === "block") {
    if (OTP_REQUIRED(u.grade) && me.grade !== "admin") return "운영진은 관리자만 정지할 수 있어요.";
    const v = String(b.value ?? "");
    if (!["", "1", "7", "30", "forever"].includes(v)) return "정지 기간이 올바르지 않아요.";
    if (v === "") await updateUser(u.sub, { block: "" }, ["blockUntil"]);
    else if (v === "forever") await updateUser(u.sub, { block: v }, ["blockUntil"]);
    else await updateUser(u.sub, { block: v, blockUntil: new Date(Date.now() + Number(v) * 86400000).toISOString() });
  } else if (b.action === "otpReset") {
    if (me.grade !== "admin") return "OTP 초기화는 관리자만 할 수 있어요.";
    await updateUser(u.sub, { otp: false, otpDue: kstPlus(OTP_GRACE_DAYS) }, ["otpSecretEnc", "otpPendingEnc", "recovery"]);
  } else return "할 일을 알 수 없어요.";
  return null;
}
