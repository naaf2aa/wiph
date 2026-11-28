import { NextResponse } from "next/server";
import { adminGuard, bad, fail } from "@/lib/auth/guard";
import { applySetup, needsSetup, type SetupPlan } from "@/lib/setup";
import { getBrand, saveBrand } from "@/lib/brand";
import { ymd } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

// 설치 마법사 완료(관리자만, 빈 사이트에서 한 번)
export async function POST(req: Request) {
  const t = await getT("admin");
  const z = await getZone();
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  if (!(await needsSetup())) return bad(t("apiAdminSetup.setupIsAlreadyComplete"), 409);
  const b = (await req.json().catch(() => null)) as SetupPlan | null;
  if (!b || !Array.isArray(b.cats) || !Array.isArray(b.boards)) return fail("err.badRequest");
  // 사이트 이름·운영자·연락처(배포판 설치는 여기서 처음 정한다). 처리방침 시행일은 오늘, 시작 연도는 올해
  if (b.site) {
    const name = String(b.site.name ?? "").trim().slice(0, 30), operator = String(b.site.operator ?? "").trim().slice(0, 30), contact = String(b.site.contact ?? "").trim().slice(0, 120);
    if (!name) return bad(t("apiAdminSetup.enterTheSiteName"));
    if (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) return bad(t("apiAdminSetup.pleaseCheckTheContact"));
    const today = ymd(z);
    await saveBrand({ ...(await getBrand()), name, ...(operator ? { operator } : {}), ...(contact ? { contact } : {}), privacyEffective: today, since: Number(today.slice(0, 4)) });
  }
  const err = await applySetup({
    type: b.type, promote: !!b.promote, telemetry: b.telemetry !== false,
    cats: b.cats.slice(0, 10).map((c) => ({ id: String(c.id), name: String(c.name), view: c.view === "gallery" ? "gallery" : "list", on: !!c.on })),
    boards: b.boards.slice(0, 10).map((x) => ({ id: String(x.id), name: String(x.name), desc: String(x.desc ?? ""), write: x.write, on: !!x.on })),
  });
  return err ? bad(err) : NextResponse.json({ ok: true });
}
