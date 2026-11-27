import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import type { Grade } from "@/lib/auth/users";
import { resolveAi } from "@/lib/ai";
import { createBot, getBotSettings, PERSONAS, removeBot, saveBotSettings, updateBot, type Persona } from "@/lib/bots";

// AI 회원 만들기·바꾸기·탈퇴, 설정(관리자만). 켜는 관리자의 AI 키를 쓴다
const isPersona = (v: unknown): v is Persona => PERSONAS.some(([k]) => k === v);
const isGrade = (v: unknown): v is Grade => ["member", "new", "staff"].includes(String(v));

export async function POST(req: Request) {
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const me = g.c!.user;
  const b = (await req.json().catch(() => ({}))) as { action?: string; sub?: string; persona?: string; grade?: string; active?: boolean; drop?: boolean; on?: boolean; perPost?: number; perDay?: number };
  if (b.action === "create") {
    if (!isPersona(b.persona)) return bad("성향을 골라 주세요.");
    const grade = isGrade(b.grade) ? b.grade : "member";
    return NextResponse.json({ ok: true, bot: await createBot(b.persona, grade) });
  }
  if (b.action === "update") {
    const sub = String(b.sub ?? "");
    if (!sub.startsWith("bot-")) return bad("AI 회원을 찾지 못했어요.", 404);
    await updateBot(sub, { ...(isPersona(b.persona) ? { persona: b.persona } : {}), ...(typeof b.active === "boolean" ? { active: b.active } : {}), ...(isGrade(b.grade) ? { grade: b.grade } : {}) });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "remove") {
    const sub = String(b.sub ?? "");
    if (!sub.startsWith("bot-")) return bad("AI 회원을 찾지 못했어요.", 404);
    return NextResponse.json({ ok: true, dropped: await removeBot(sub, !!b.drop) });
  }
  if (b.action === "settings") {
    const s = await getBotSettings();
    if (b.on && !(await resolveAi(me.sub, me.grade))) return bad("AI 연결이 없어요. 내 정보 > AI 연결에서 관리자 API 키를 넣어 주세요.");
    const perPost = [1, 2, 3].includes(Number(b.perPost)) ? Number(b.perPost) : s.perPost;
    const perDay = [5, 10, 20, 50].includes(Number(b.perDay)) ? Number(b.perDay) : s.perDay;
    // 켜는 순간부터 공개되는 글에만 단다(옛 글에 몰려 달리지 않게). 키는 켠 관리자의 것
    await saveBotSettings({ on: !!b.on, perPost, perDay, owner: b.on ? me.sub : s.owner, since: b.on && !s.on ? new Date().toISOString() : s.since });
    return NextResponse.json({ ok: true });
  }
  return bad("알 수 없는 요청이에요.");
}
