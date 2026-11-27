import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { adminGuard, bad } from "@/lib/auth/guard";
import { REGION } from "@/lib/aws";
import { countAi, createAiJob, resolveAi } from "@/lib/ai";
import { applyOp, collectCandidates, toLines, type Scope } from "@/lib/ai-manage";

// AI 콘텐츠 관리(관리자만, 관리자의 AI 키). run: 후보를 모아 AI에 고르게 한다. apply: 관리자가 고른 것만 지우기·비공개
const s3 = new S3Client({ region: REGION });
const BUCKET = process.env.MEDIA_BUCKET ?? "";

export async function POST(req: Request) {
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const me = g.c!.user;
  const b = (await req.json().catch(() => ({}))) as { action?: string; prompt?: string; scope?: string[]; days?: number; op?: string; ids?: string[] };
  if (b.action === "run") {
    const prompt = String(b.prompt ?? "").trim().slice(0, 1000);
    if (prompt.length < 4) return bad("무엇을 모으거나 정리할지 적어 주세요.");
    const scope = (b.scope ?? []).filter((x): x is Scope => ["post", "bpost", "comment"].includes(x));
    if (!scope.length) return bad("찾을 곳을 하나 이상 골라 주세요.");
    const ai = await resolveAi(me.sub, me.grade);
    if (!ai) return bad("AI 연결이 없어요. 내 정보 > AI 연결에서 API 키를 넣어 주세요.");
    const days = [0, 7, 30, 90, 365].includes(Number(b.days)) ? Number(b.days) : 0;
    const cands = await collectCandidates(scope, days);
    if (!cands.length) return bad("고른 곳과 기간에 글이 없어요.");
    const file = `work/manage/${randomBytes(8).toString("hex")}.jsonl`;
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: file, Body: toLines(cands), ContentType: "application/x-ndjson; charset=utf-8" }));
    const job = await createAiJob(me.sub, ai.ref, { mode: "manage", prompt, file });
    if (typeof job !== "string") return bad(job.error, 429);
    await countAi("manageRun");
    return NextResponse.json({ job, candidates: cands.map(({ id, kind, where, who, at, title, text, href, stats }) => ({ id, kind, where, who, at: at.slice(0, 10), title, text, href, stats })) });
  }
  if (b.action === "apply") {
    const op = b.op === "unpublish" ? "unpublish" : b.op === "delete" ? "delete" : null;
    if (!op) return bad("할 일을 알 수 없어요.");
    const ids = (b.ids ?? []).map(String).filter(Boolean);
    if (!ids.length) return bad("고른 것이 없어요.");
    if (op === "unpublish" && ids.some((x) => !x.startsWith("p:"))) return bad("비공개는 블로그 글만 할 수 있어요.");
    const r = await applyOp(op, ids, me.sub);
    await countAi(op === "delete" ? "manageDelete" : "manageUnpublish", r.done);
    return NextResponse.json({ ok: true, ...r });
  }
  return bad("알 수 없는 요청이에요.");
}
