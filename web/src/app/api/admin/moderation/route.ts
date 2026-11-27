import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/auth/guard";
import { saveMod } from "@/lib/moderation";

// 자동 걸러내기 설정(관리자만)
export async function POST(req: Request) {
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { on?: boolean; words?: string; newLinks?: number; dup?: boolean };
  const words = [...new Set(String(b.words ?? "").split(/[\n,]/).map((w) => w.trim()).filter((w) => w.length >= 2 && w.length <= 30))].slice(0, 300);
  const newLinks = [-1, 0, 1, 2, 3, 5].includes(Number(b.newLinks)) ? Number(b.newLinks) : 1;
  await saveMod({ on: b.on !== false, words, newLinks, dup: b.dup !== false });
  return NextResponse.json({ ok: true, count: words.length });
}
