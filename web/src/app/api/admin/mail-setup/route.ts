import { NextResponse } from "next/server";
import { adminGuard, bad, fail } from "@/lib/auth/guard";
import { callDeployer, isOneClick } from "@/lib/deploy";
import { getT } from "@/i18n/server";

// 관리 > 구독 > 메일 보내기 준비(원클릭 설치만): 상태, 도메인 인증 시작, 발송 승인 신청을 배포 도우미에게 맡긴다
export async function GET() {
  const t = await getT("admin");
  const g = await adminGuard({ write: false, adminOnly: true }); if (g.err) return g.err;
  if (!isOneClick()) return bad(t("apiAdminMailSetup.thisScreenIsFor"), 404);
  const r = await callDeployer({ action: "mail-status" }).catch((e) => ({ error: (e as Error).message }));
  return r.error ? bad(r.error, 502) : NextResponse.json(r);
}

export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  if (!isOneClick()) return bad(t("apiAdminMailSetup.thisScreenIsFor"), 404);
  const b = (await req.json().catch(() => ({}))) as { action?: string; email?: string; volume?: number };
  const action = b.action === "setup" ? "mail-setup" : b.action === "request" ? "mail-request" : null;
  if (!action) return fail("err.unknownAction");
  const r = await callDeployer({ action, email: b.email, volume: b.volume }).catch((e) => ({ error: (e as Error).message }));
  return r.error ? bad(r.error) : NextResponse.json(r);
}
