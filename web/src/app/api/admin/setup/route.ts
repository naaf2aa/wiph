import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { applySetup, needsSetup, type SetupPlan } from "@/lib/setup";
import { getBrand, saveBrand } from "@/lib/brand";
import { kstDate } from "@/lib/sun";

// 설치 마법사 완료(관리자만, 빈 사이트에서 한 번)
export async function POST(req: Request) {
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  if (!(await needsSetup())) return bad("이미 설정을 마친 사이트예요. 메뉴·카테고리와 게시판 화면에서 바꿔 주세요.", 409);
  const b = (await req.json().catch(() => null)) as SetupPlan | null;
  if (!b || !Array.isArray(b.cats) || !Array.isArray(b.boards)) return bad("잘못된 요청이에요.");
  // 사이트 이름·운영자·연락처(배포판 설치는 여기서 처음 정한다). 처리방침 시행일은 오늘, 시작 연도는 올해
  if (b.site) {
    const name = String(b.site.name ?? "").trim().slice(0, 30), operator = String(b.site.operator ?? "").trim().slice(0, 30), contact = String(b.site.contact ?? "").trim().slice(0, 120);
    if (!name) return bad("사이트 이름을 적어 주세요.");
    if (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) return bad("연락 메일 주소를 확인해 주세요.");
    const today = kstDate(new Date().toISOString()).replace(/\./g, "-");
    await saveBrand({ ...(await getBrand()), name, ...(operator ? { operator } : {}), ...(contact ? { contact } : {}), privacyEffective: today, since: Number(today.slice(0, 4)) });
  }
  const err = await applySetup({
    type: b.type, promote: !!b.promote, telemetry: b.telemetry !== false,
    cats: b.cats.slice(0, 10).map((c) => ({ id: String(c.id), name: String(c.name), view: c.view === "gallery" ? "gallery" : "list", on: !!c.on })),
    boards: b.boards.slice(0, 10).map((x) => ({ id: String(x.id), name: String(x.name), desc: String(x.desc ?? ""), write: x.write, on: !!x.on })),
  });
  return err ? bad(err) : NextResponse.json({ ok: true });
}
