import { NextResponse } from "next/server";
import { closeReport } from "@/lib/admin-people";
import { adminGuard, bad } from "@/lib/auth/guard";
import { deleteComment } from "@/lib/comments";
import { getT } from "@/i18n/server";

// 신고 처리: 문제없음(닫기) 또는 댓글 지우고 닫기
export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard(); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { pk?: string; sk?: string; action?: "keep" | "remove"; tpk?: string; csk?: string };
  if (!String(b.pk ?? "").startsWith("REPORT#") || !b.sk) return bad(t("apiAdminReports.couldntFindTheReport"), 404);
  if (b.action === "remove") {
    if (!/^(POST#|BPOST#)/.test(String(b.tpk ?? "")) || !String(b.csk ?? "").startsWith("CMT#")) return bad(t("apiAdminReports.couldntFindTheComment"));
    await deleteComment(String(b.tpk), String(b.csk));
    await closeReport(String(b.pk), String(b.sk), "removed", g.c!.user.sub);
  } else if (b.action === "keep") {
    await closeReport(String(b.pk), String(b.sk), "kept", g.c!.user.sub);
  } else return bad(t("apiAdminAiManage.unknownAction"));
  return NextResponse.json({ ok: true });
}
