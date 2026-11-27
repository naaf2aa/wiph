import { NextResponse } from "next/server";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { OTP_REQUIRED, type User } from "@/lib/auth/users";
import { bstatus, canWrite, createBoardPost, deleteBoardPost, getBoard, getBoardPost, updateBoardPost, type BPost, firstPhoto } from "@/lib/boards";
import { renderMarkdown } from "@/lib/markdown";
import type { Photo } from "@/lib/types";
import { markPosted, screen } from "@/lib/moderation";
import { cleanPoll, pollInit } from "@/lib/polls";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const HOUR = 3600_000;
const WHY: Record<string, string> = { login: "로그인한 뒤에 쓸 수 있어요.", blocked: "이용이 정지된 동안에는 글을 쓸 수 없어요.", grade: "이 게시판에 글을 쓸 수 있는 등급이 아니에요.", otp: "보안 설정(OTP) 기한이 지나 새 글을 쓸 수 없어요. 설정하면 바로 다시 쓸 수 있어요." };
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
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const c = await currentUser();
  const b = (await req.json().catch(() => ({}))) as Body;
  const board = await getBoard(String(b.board ?? ""));
  if (!board) return bad("게시판을 찾지 못했어요.", 404);
  const w = canWrite(c?.user ?? null, board);
  if (!w.ok) return bad(WHY[w.why!] ?? "글을 쓸 수 없어요.", w.why === "login" ? 401 : 403);
  const user = c!.user;
  const title = String(b.title ?? "").trim(), text = String(b.body ?? "");
  if (!title || title.length > 80) return bad("제목은 1~80자로 써 주세요.");
  if (!text.trim()) return bad("내용을 써 주세요.");
  if (text.length > 20000) return bad("내용은 2만 자까지 쓸 수 있어요.");
  if (b.poll && !cleanPoll(b.poll)) return bad("투표는 고를 것이 두 개 이상이어야 하고, 마감은 10분 뒤부터 1년 안으로 정해 주세요.");
  const blockedBy = await screen(user, `${title}\n${text}`, "post");
  if (blockedBy) return bad(blockedBy);
  const now = Date.now();
  const pub = b.publishAt ? Date.parse(b.publishAt) : NaN;
  const exp = b.expireAt ? Date.parse(b.expireAt) : NaN;
  if (b.publishAt && (Number.isNaN(pub) || pub < now - 60_000)) return bad("공개 시각을 지금 이후로 골라 주세요.");
  if (b.expireAt && (Number.isNaN(exp) || exp - (Number.isNaN(pub) ? now : pub) < HOUR)) return bad("사라지는 시각은 공개 시각보다 1시간 이상 뒤여야 해요.");
  const last = (user as User & { lastPostAt?: string }).lastPostAt;
  if (!isStaff(user, c!.session.otpVerified) && last && now - Date.parse(last) < 60_000) return bad("글은 1분에 한 번 쓸 수 있어요.", 429);
  const photos = board.files ? cleanPhotos(b.photos) : {};
  if (board.needPhoto && !Object.keys(photos).length) return bad("이 게시판은 사진을 한 장 이상 올려야 해요.");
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
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const c = await currentUser();
  if (!c) return bad("로그인이 필요해요.", 401);
  const b = (await req.json().catch(() => ({}))) as Body;
  const board = await getBoard(String(b.board ?? ""));
  const p = board && (await getBoardPost(board.id, Number(b.no)));
  if (!board || !p) return bad("글을 찾지 못했어요.", 404);
  if (p.sub !== c.user.sub && !isStaff(c.user, c.session.otpVerified)) return bad("내가 쓴 글만 고칠 수 있어요.", 403);
  if (bstatus(p) === "gone") return bad("사라진 글은 고칠 수 없어요.");
  const timed = !!(p.publishAt || p.expireAt);
  const title = String(b.title ?? "").trim(), text = String(b.body ?? "");
  if (timed && title !== p.title) return bad("공개 예정이거나 사라지는 글은 제목을 바꿀 수 없어요.");
  if (!title || title.length > 80) return bad("제목은 1~80자로 써 주세요.");
  if (!text.trim() || text.length > 20000) return bad("내용은 1~2만 자로 써 주세요.");
  const blockedBy = await screen(c.user, `${title}\n${text}`, "post");
  if (blockedBy && blockedBy.startsWith("같은 내용") === false) return bad(blockedBy); // 고치기는 도배 확인을 하지 않는다
  const photos = board.files ? cleanPhotos(b.photos) : {};
  if (board.needPhoto && !Object.keys(photos).length) return bad("이 게시판은 사진을 한 장 이상 올려야 해요.");
  await updateBoardPost(board.id, p.no, { title, body: text, html: await renderMarkdown(text, photos), secret: board.secret && !!b.secret, photos, files: board.files ? cleanFiles(b.files) : [],
    thumb: firstPhoto(text, photos) ?? null, // 사진을 모두 빼면 대표 사진도 지운다
    // 한 번 AI 표시가 붙은 글은 고쳐도 표시를 뺄 수 없다(도움↔작성은 바꿀 수 있다)
    ...(cleanAi(b.ai) ?? p.ai ? { ai: cleanAi(b.ai) ?? p.ai } : {}) });
  return NextResponse.json({ ok: true, url: `/board/${board.id}/${p.no}` });
}

// 지우기: 쓴 사람 또는 운영진. 번호는 다시 쓰지 않는다.
export async function DELETE(req: Request) {
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const c = await currentUser();
  if (!c) return bad("로그인이 필요해요.", 401);
  const b = (await req.json().catch(() => ({}))) as Body;
  const p = await getBoardPost(String(b.board ?? ""), Number(b.no));
  if (!p) return bad("글을 찾지 못했어요.", 404);
  if (p.sub !== c.user.sub && !isStaff(c.user, c.session.otpVerified)) return bad("지울 수 있는 권한이 없어요.", 403);
  await deleteBoardPost(p.board, p.no);
  return NextResponse.json({ ok: true, url: `/board/${p.board}` });
}
