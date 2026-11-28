import { NextResponse, type NextRequest } from "next/server";
import { bad, fail } from "@/lib/auth/guard";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { otpState, type User } from "@/lib/auth/users";
import { allows, boardRules } from "@/lib/access";
import { getBoard } from "@/lib/boards";
import { resolveTarget, type CTarget } from "@/lib/comment-target";
import { listComments } from "@/lib/comments";
import { AI_PROVIDERS, countAi, createAiJob, getAiJob, hasOwnAi, removeMyAi, resolveAi, saveMyAi, type AiMode, type AiProvider } from "@/lib/ai";
import { getT } from "@/i18n/server";

// 회원 각자의 AI 연결(내 정보 > AI 연결)과 글쓰기 도우미(관리 글쓰기, 게시판 글쓰기의 "AI로 쓰기").
// 댓글 AI(추천 받기, AI로 쓰기)도 여기서 받는다(action "comment"). 게시판·블로그마다 관리 > 게시판의 AI 설정을 따른다.
// 요금은 각자 넣은 키의 계정으로 나간다. 관리 > AI로 작성(자료 기반)은 /api/admin/work.
const MODES: AiMode[] = ["draft", "continue", "polish"];

async function me() {
  const c = await currentUser();
  return c?.user.nick ? c : null;
}

/** ?job=<번호>: 작업 결과(자기 것만). 없으면 내 연결 상태 */
export async function GET(req: NextRequest) {
  const tt = await getT("public");
  const c = await me(); if (!c) return fail("err.needLogin", 401);
  const id = req.nextUrl.searchParams.get("job");
  if (id) { const job = await getAiJob(id, c.user.sub); return job ? NextResponse.json(job) : bad(tt("apiAi.couldntFindTheJob"), 404); }
  const r = await resolveAi(c.user.sub, c.user.grade);
  return NextResponse.json({ ready: !!r, provider: r?.cfg.provider, name: r ? `${AI_PROVIDERS[r.cfg.provider].name} · ${r.cfg.model}${r.cfg.shared ? tt("apiAi.siteSharedKey") : ""}` : undefined });
}

export async function POST(req: Request) {
  const tt = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await me(); if (!c) return fail("err.needLogin", 401);
  const sub = c.user.sub;
  const b = (await req.json().catch(() => ({}))) as { action?: string; provider?: string; model?: string; key?: string; mode?: string; prompt?: string; context?: string; title?: string; board?: string; target?: CTarget; kind?: string; draft?: string; parent?: string };
  if (b.action === "remove") { await removeMyAi(sub); return NextResponse.json({ ok: true }); }
  if (b.action === "config") {
    const provider = b.provider as AiProvider;
    if (!(provider in AI_PROVIDERS)) return bad(tt("apiAi.chooseAService"));
    const model = String(b.model ?? "").trim() || AI_PROVIDERS[provider].defaultModel;
    if (!/^[A-Za-z0-9._:/-]{2,80}$/.test(model)) return bad(tt("apiAi.theModelNameIsnt"));
    const key = String(b.key ?? "").trim();
    if (key && (key.length < 20 || key.length > 300 || /\s/.test(key))) return bad(tt("apiAi.theApiKeyFormat"));
    if (!key && !(await hasOwnAi(sub))) return bad(tt("apiAi.enterTheApiKey"));
    await saveMyAi(sub, provider, model, key || undefined);
    return NextResponse.json({ ok: true });
  }
  if (b.action === "run") {
    if (otpState(c.user) === "overdue") return bad(tt("apiAi.yourOtpSetupDeadline"), 403);
    // 게시판 글쓰기는 그 게시판 설정을 따른다. 운영진이 아니면 게시판 없이(관리 글쓰기) 쓸 수 없다.
    const staff = c.user.grade === "admin" || c.user.grade === "staff";
    if (b.board || !staff) {
      const board = b.board ? await getBoard(String(b.board)) : null;
      if (!board) return bad(tt("apiAi.aiIsntAvailableOn"), 403);
      if (!allows(c.user.grade, boardRules(board).aiPost)) return bad(tt("apiAi.aiWritingIsntAvailable"), 403);
    }
    const r = await resolveAi(sub, c.user.grade);
    if (!r) return bad(tt("apiAi.noAiConnectionAdd"));
    const mode = MODES.includes(b.mode as AiMode) ? (b.mode as AiMode) : "draft";
    const prompt = String(b.prompt ?? "").slice(0, 4000), context = String(b.context ?? "").slice(0, 60000), title = String(b.title ?? "").slice(0, 120);
    if (mode === "draft" && prompt.trim().length < 2) return bad(tt("apiAi.describeWhatToWrite"));
    if (mode !== "draft" && !context.trim()) return bad(tt("apiAi.theContentIsEmpty"));
    const job = await createAiJob(sub, r.ref, { mode, prompt, context, title });
    if (typeof job !== "string") return bad(job.error, 429);
    await countAi(`helper${mode[0].toUpperCase()}${mode.slice(1)}`);
    return NextResponse.json({ job });
  }
  if (b.action === "comment") return commentJob(c.user, b);
  return fail("err.unknownAction");
}

/* 댓글 AI. 글과 댓글은 서버가 직접 읽어 맥락으로 넣는다(화면이 보낸 글을 믿지 않는다).
   suggest: 서로 다른 방향의 댓글 3개 / write: 요청(과 쓰던 댓글)으로 댓글 하나 */
const blockedNow = (u: User) => u.block === "forever" || (!!u.blockUntil && Date.parse(u.blockUntil) > Date.now());
async function commentJob(user: User, b: { target?: CTarget; kind?: string; prompt?: string; draft?: string; parent?: string }) {
  const tt = await getT("public");
  if (otpState(user) === "overdue" || blockedNow(user)) return bad(tt("apiAi.youCantCommentRight"), 403);
  const t = await resolveTarget(b.target, true);
  if (!t) return bad(tt("apiComments.postNotFound"), 404);
  if (!allows(user.grade, t.rules.read) || !allows(user.grade, t.rules.comment) || !allows(user.grade, t.rules.aiComment)) return bad(tt("apiAi.commentAiIsntAvailable"), 403);
  const kind = b.kind === "write" ? "write" : "suggest";
  const prompt = String(b.prompt ?? "").trim().slice(0, 500), draft = String(b.draft ?? "").trim().slice(0, 1000);
  if (kind === "write" && !prompt && !draft) return bad(tt("apiAi.describeWhatCommentTo"));
  const r = await resolveAi(user.sub, user.grade);
  if (!r) return bad(tt("apiAi.noAiConnectionAdd"));
  const all = (await listComments(t.pk)).filter((x) => !x.deleted);
  const parent = b.parent ? all.find((x) => x.sk === b.parent) : undefined;
  // 댓글은 최근 40개, 합쳐 8천 자까지. 글은 1만 2천 자까지
  let left = 8000;
  const lines: string[] = [];
  // i18n-ok-begin AI에게만 보내는 자료 틀(결과 언어는 AI 함수가 사이트 언어로 맞춘다)
  for (const x of all.slice(-40).reverse()) {
    const line = `${x.parent ? "  └ " : ""}${x.nick}${x.sub === user.sub ? "(나)" : ""}: ${x.text.replace(/\s+/g, " ")}`;
    if ((left -= line.length) < 0) break;
    lines.unshift(line);
  }
  const body = t.body.length > 12000 ? `${t.body.slice(0, 12000)}\n(글이 길어 여기까지)` : t.body;
  const context = [
    `<글 제목>${t.title}</글 제목>`,
    `<글 본문>\n${body}\n</글 본문>`,
    lines.length ? `<지금까지 달린 댓글>\n${lines.join("\n")}\n</지금까지 달린 댓글>` : "(아직 댓글 없음)",
    parent ? `<답글을 달 댓글>${parent.nick}: ${parent.text}</답글을 달 댓글>` : "",
    `<댓글 쓰는 사람>${user.nick}</댓글 쓰는 사람>`,
  ].filter(Boolean).join("\n\n"); // i18n-ok-end
  const job = await createAiJob(user.sub, r.ref, { mode: "comment", prompt: kind === "write" ? prompt : "", context, kind, ...(draft ? { draft } : {}) });
  if (typeof job !== "string") return bad(job.error, 429);
  await countAi(kind === "write" ? "commentWrite" : "commentSuggest");
  return NextResponse.json({ job });
}
