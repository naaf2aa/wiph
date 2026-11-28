import { NextResponse } from "next/server";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { OTP_REQUIRED, type User } from "@/lib/auth/users";
import { bstatus, canWrite, createBoardPost, deleteBoardPost, getBoard, getBoardPost, updateBoardPost, type BPost, firstPhoto } from "@/lib/boards";
import { renderMarkdown } from "@/lib/markdown";
import type { Photo } from "@/lib/types";
import { markPosted, screen } from "@/lib/moderation";
import { cleanPoll, pollInit } from "@/lib/polls";
import { fail } from "@/lib/auth/guard";
import { getT } from "@/i18n/server";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const HOUR = 3600_000;
const WHY = { login: "apiBoardsPosts.whyLogin", blocked: "boardIdWrite.blocked", grade: "apiBoardsPosts.whyGrade", otp: "boardIdWrite.otp" } as const;
const isStaff = (u: User, otpVerified: boolean) => OTP_REQUIRED(u.grade) && (u.otp || u.passkey) && otpVerified;

const okKey = (k: unknown) => typeof k === "string" && /^media\/[a-f0-9]{16}$/.test(k);
function cleanPhotos(v: unknown): Record<string, Photo> {
  const out: Record<string, Photo> = {};
  if (!v || typeof v !== "object") return out;
  for (const [id, p] of Object.entries(v as Record<string, Photo>).slice(0, 30)) {
    if (!/^\d{2,3}$/.test(id) || !okKey(p?.key)) continue;
    out[id] = { key: p.key, w: Number(p.w) || 0, h: Number(p.h) || 0, cap: String(p.cap ?? "").slice(0, 120), exif: String(p.exif ?? "").slice(0, 120), showExif: !!p.showExif };
  }
  return out;
}
function cleanFiles(v: unknown): BPost["files"] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 10).filter((f) => typeof f?.key === "string" && /^files\/[a-f0-9]{16}\//.test(f.key))
    .map((f) => ({ name: String(f.name).slice(0, 120), size: String(f.size).slice(0, 20), type: String(f.type).slice(0, 10), key: String(f.key) }));
}

const cleanAi = (v: unknown): BPost["ai"] => (v === "help" || v === "write" ? v : undefined);
type Body = { poll?: unknown; ai?: string; board?: string; no?: number; title?: string; body?: string; secret?: boolean; publishAt?: string | null; expireAt?: string | null; photos?: unknown; files?: unknown };

// 새 글
export async function POST(req: Request) {
  const t = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  const b = (await req.json().catch(() => ({}))) as Body;
  const board = await getBoard(String(b.board ?? ""));
  if (!board) return bad(t("apiBoardsPosts.couldntFindTheBoard"), 404);
  const w = canWrite(c?.user ?? null, board);
  if (!w.ok) return bad(w.why && w.why in WHY ? t(WHY[w.why as keyof typeof WHY]) : t("apiBoardsPosts.youCantPost"), w.why === "login" ? 401 : 403);
  const user = c!.user;
  const title = String(b.title ?? "").trim(), text = String(b.body ?? "");
  if (!title || title.length > 80) return bad(t("apiBoardsPosts.use180Characters"));
  if (!text.trim()) return bad(t("boardForm.pleaseWriteTheContent"));
  if (text.length > 20000) return bad(t("apiBoardsPosts.contentCanBeUp"));
  if (b.poll && !cleanPoll(b.poll)) return bad(t("apiBoardsPosts.aPollNeedsAt"));
  const blockedBy = await screen(user, `${title}\n${text}`, "post");
  if (blockedBy) return bad(blockedBy);
  const now = Date.now();
  const pub = b.publishAt ? Date.parse(b.publishAt) : NaN;
  const exp = b.expireAt ? Date.parse(b.expireAt) : NaN;
  if (b.publishAt && (Number.isNaN(pub) || pub < now - 60_000)) return bad(t("apiBoardsPosts.chooseAPublishTime"));
  if (b.expireAt && (Number.isNaN(exp) || exp - (Number.isNaN(pub) ? now : pub) < HOUR)) return bad(t("apiBoardsPosts.theDisappearTimeMust"));
  const last = (user as User & { lastPostAt?: string }).lastPostAt;
  if (!isStaff(user, c!.session.otpVerified) && last && now - Date.parse(last) < 60_000) return bad(t("apiBoardsPosts.youCanPostOnce"), 429);
  const photos = board.files ? cleanPhotos(b.photos) : {};
  if (board.needPhoto && !Object.keys(photos).length) return bad(t("apiBoardsPosts.thisBoardRequiresAt"));
  const thumb = firstPhoto(text, photos);
  const no = await createBoardPost(board.id, {
    title, body: text, html: await renderMarkdown(text, photos), sub: user.sub, ...(thumb ? { thumb } : {}),
    secret: board.secret && !!b.secret, photos, files: board.files ? cleanFiles(b.files) : [],
    ...(cleanAi(b.ai) ? { ai: cleanAi(b.ai) } : {}),
    ...(cleanPoll(b.poll) ? pollInit(cleanPoll(b.poll)!) : {}),
    ...(Number.isNaN(pub) ? {} : { publishAt: new Date(pub).toISOString() }),
    ...(Number.isNaN(exp) ? {} : { expireAt: new Date(exp).toISOString() }),
  });
  await markPosted(user, `${title}\n${text}`, "post");
  const { updateUser } = await import("@/lib/auth/users");
  await updateUser(user.sub, { lastPostAt: new Date().toISOString() } as Partial<User>);
  return NextResponse.json({ ok: true, url: `/board/${board.id}/${no}` });
}

// 고치기: 쓴 사람(또는 운영진). 공개 예정·사라지는 글은 제목과 시간 설정을 바꿀 수 없다.
export async function PATCH(req: Request) {
  const t = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  if (!c) return fail("err.needLogin", 401);
  const b = (await req.json().catch(() => ({}))) as Body;
  const board = await getBoard(String(b.board ?? ""));
  const p = board && (await getBoardPost(board.id, Number(b.no)));
  if (!board || !p) return bad(t("apiBoardsPosts.couldntFindThePost"), 404);
  if (p.sub !== c.user.sub && !isStaff(c.user, c.session.otpVerified)) return bad(t("apiBoardsPosts.youCanOnlyEdit"), 403);
  if (bstatus(p) === "gone") return bad(t("apiBoardsPosts.disappearedPostsCantBe"));
  const timed = !!(p.publishAt || p.expireAt);
  const title = String(b.title ?? "").trim(), text = String(b.body ?? "");
  if (timed && title !== p.title) return bad(t("apiBoardsPosts.youCantChangeThe"));
  if (!title || title.length > 80) return bad(t("apiBoardsPosts.use180Characters"));
  if (!text.trim() || text.length > 20000) return bad(t("apiBoardsPosts.contentMustBe1"));
  const blockedBy = await screen(c.user, `${title}\n${text}`, "post", { skipDup: true }); // 고치기는 도배 확인을 하지 않는다
  if (blockedBy) return bad(blockedBy);
  const photos = board.files ? cleanPhotos(b.photos) : {};
  if (board.needPhoto && !Object.keys(photos).length) return bad(t("apiBoardsPosts.thisBoardRequiresAt"));
  await updateBoardPost(board.id, p.no, { title, body: text, html: await renderMarkdown(text, photos), secret: board.secret && !!b.secret, photos, files: board.files ? cleanFiles(b.files) : [],
    thumb: firstPhoto(text, photos) ?? null, // 사진을 모두 빼면 대표 사진도 지운다
    // 한 번 AI 표시가 붙은 글은 고쳐도 표시를 뺄 수 없다(도움↔작성은 바꿀 수 있다)
    ...(cleanAi(b.ai) ?? p.ai ? { ai: cleanAi(b.ai) ?? p.ai } : {}) });
  return NextResponse.json({ ok: true, url: `/board/${board.id}/${p.no}` });
}

// 지우기: 쓴 사람 또는 운영진. 번호는 다시 쓰지 않는다.
export async function DELETE(req: Request) {
  const t = await getT("public");
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  if (!c) return fail("err.needLogin", 401);
  const b = (await req.json().catch(() => ({}))) as Body;
  const p = await getBoardPost(String(b.board ?? ""), Number(b.no));
  if (!p) return bad(t("apiBoardsPosts.couldntFindThePost"), 404);
  if (p.sub !== c.user.sub && !isStaff(c.user, c.session.otpVerified)) return bad(t("apiBoardsPosts.youDontHavePermission"), 403);
  await deleteBoardPost(p.board, p.no);
  return NextResponse.json({ ok: true, url: `/board/${p.board}` });
}
