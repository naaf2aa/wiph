import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { EMAIL_RE, getMailSettings, saveMailSettings, sendTest } from "@/lib/mail";

// 관리 > 구독: 이메일 구독 켜기·보내는 주소, 시험 메일(관리자만)
export async function POST(req: Request) {
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { action?: string; on?: boolean; from?: string; to?: string };
  if (b.action === "test") {
    // 받는 주소: 화면에서 넣은 주소(패스키 관리자는 계정 메일이 없다), 없으면 관리자 계정 메일
    const to = String(b.to ?? "").trim() || g.c!.user.email;
    if (!EMAIL_RE.test(to)) return bad("시험 메일을 받을 주소를 넣어 주세요.");
    try { await sendTest(to); return NextResponse.json({ ok: true, to }); }
    catch (e) { const n = (e as Error).name; return bad(n === "MessageRejected" ? "SES가 거절했어요. 아직 발송 승인 전이면 SES에서 인증한 주소로만 보낼 수 있어요. 승인을 받은 뒤 다시 해 주세요." : `보내지 못했어요(${n}).`); }
  }
  const from = String(b.from ?? "").trim().toLowerCase();
  if (from && !/^[a-z0-9._-]{1,40}$/.test(from)) return bad("보내는 주소는 영문 소문자, 숫자, . _ - 로 써 주세요.");
  const prev = await getMailSettings();
  await saveMailSettings({ ...prev, on: !!b.on, ...(from ? { from } : {}) });
  return NextResponse.json({ ok: true });
}
