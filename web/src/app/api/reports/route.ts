import { NextResponse } from "next/server";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { getBoard, getBoardPost } from "@/lib/boards";
import { addReport, getComment, reportReasonId } from "@/lib/comments";
import { fail } from "@/lib/auth/guard";
import { getPost } from "@/lib/db";
import { getT } from "@/i18n/server";

type Body = { type?: "comment" | "bpost"; target?: { type: "post"; slug: string } | { type: "bpost"; board: string; no: number }; sk?: string; reason?: string; memo?: string };

// 신고 접수: 댓글(블로그·게시판) 또는 게시판 글. 로그인한 사람만, 이유는 정해진 5가지 중 하나.
export async function POST(req: Request) {
  const tt = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  if (!c) return NextResponse.json({ error: tt("apiReports.logInToReport") }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Body;
  const reason = reportReasonId(String(b.reason ?? ""));
  if (!reason) return fail("err.pickReason");
  const memo = String(b.memo ?? "").slice(0, 300);
  const t = b.target;
  let pk = "", href = "";
  if (t?.type === "post") { const p = await getPost(String(t.slug)); if (p) { pk = `POST#${p.slug}`; href = `/posts/${p.slug}`; } }
  else if (t?.type === "bpost") { const bd = await getBoard(String(t.board)); const p = bd && (await getBoardPost(bd.id, Number(t.no))); if (bd && p) { pk = `BPOST#${bd.id}#${p.no}`; href = `/board/${bd.id}/${p.no}`; } }
  if (!pk) return NextResponse.json({ error: tt("apiBoardsPosts.couldntFindThePost") }, { status: 404 });
  if (b.type === "comment") {
    const cm = await getComment(pk, String(b.sk ?? ""));
    if (!cm) return NextResponse.json({ error: tt("apiComments.couldntFindTheComment2") }, { status: 404 });
    if (cm.sub === c.user.sub) return NextResponse.json({ error: tt("apiReports.youCantReportYour") }, { status: 400 });
    await addReport({ type: "comment", pk, sk: cm.sk, href }, reason, memo, c.user.sub);
  } else if (b.type === "bpost" && t?.type === "bpost") {
    const p = await getBoardPost(String(t.board), Number(t.no));
    if (p?.sub === c.user.sub) return NextResponse.json({ error: tt("apiReports.youCantReportYour2") }, { status: 400 });
    await addReport({ type: "bpost", pk, href }, reason, memo, c.user.sub);
  } else return NextResponse.json({ error: tt("apiReports.unknownReportTarget") }, { status: 400 });
  return NextResponse.json({ ok: true });
}
