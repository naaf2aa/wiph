import { NextResponse } from "next/server";
import { setCategoryFields } from "@/lib/admin";
import { adminGuard, bad } from "@/lib/auth/guard";
import type { Grade } from "@/lib/auth/users";
import { AI_LEVELS, BOT_LEVELS, cleanLevel, READ_LEVELS, WRITE_LEVELS, type Level } from "@/lib/access";
import { getBoard, setBoardFields } from "@/lib/boards";
import { getCategories } from "@/lib/db";

// 권한 바꾸기(관리자만). 칸 하나씩 저장한다. 하위 카테고리는 값을 비우면("") 상위 카테고리를 따른다.
const ALLOWED: Record<string, Level[]> = { read: READ_LEVELS, write: WRITE_LEVELS, comment: WRITE_LEVELS, aiPost: AI_LEVELS, aiComment: AI_LEVELS, bots: BOT_LEVELS };

export async function POST(req: Request) {
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { kind?: string; id?: string; field?: string; value?: string };
  const field = String(b.field ?? ""), id = String(b.id ?? "");
  if (!(field in ALLOWED)) return bad("바꿀 항목을 알 수 없어요.");
  if (b.kind === "board") {
    if (!(await getBoard(id))) return bad("게시판을 찾지 못했어요.", 404);
    const v = cleanLevel(b.value, ALLOWED[field]);
    if (!v) return bad("값이 올바르지 않아요.");
    await setBoardFields(id, field === "write" ? { write: v as Grade } : { [field]: v });
    return NextResponse.json({ ok: true });
  }
  if (b.kind === "cat") {
    if (!["read", "comment", "aiComment", "bots"].includes(field)) return bad("블로그에서는 바꿀 수 없는 항목이에요.");
    const cats = await getCategories();
    const c = cats.find((x) => x.id === id);
    if (!c) return bad("카테고리를 찾지 못했어요.", 404);
    if (b.value === "" && c.parent) { await setCategoryFields(id, {}, [field as "read"]); return NextResponse.json({ ok: true }); }
    const v = cleanLevel(b.value, ALLOWED[field]);
    if (!v) return bad("값이 올바르지 않아요.");
    await setCategoryFields(id, { [field]: v });
    return NextResponse.json({ ok: true });
  }
  return bad("어디를 바꿀지 알 수 없어요.");
}
