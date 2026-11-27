import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { getMailSettings, saveMailSettings, sendTest } from "@/lib/mail";

// 관리 > 구독: 이메일 구독 켜기·보내는 주소, 시험 메일(관리자만)
export async function POST(req: Request) {
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { action?: string; on?: boolean; from?: string };
  if (b.action === "test") {
    try { await sendTest(g.c!.user.email); return NextResponse.json({ ok: true, to: g.c!.user.email }); }
    catch (e) { const n = (e as Error).name; return bad(n === "MessageRejected" ? "SES가 거절했어요. 아직 승인 전(샌드박스)이면 받는 주소도 SES에서 인증해야 해요." : `보내지 못했어요(${n}).`); }
  }
  const from = String(b.from ?? "").trim().toLowerCase();
  if (from && !/^[a-z0-9._-]{1,40}$/.test(from)) return bad("보내는 주소는 영문 소문자, 숫자, . _ - 로 써 주세요.");
  const prev = await getMailSettings();
  await saveMailSettings({ ...prev, on: !!b.on, ...(from ? { from } : {}) });
  return NextResponse.json({ ok: true });
}
