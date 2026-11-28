import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { adminGuard, bad, fail } from "@/lib/auth/guard";
import { getBrand, PREVIEW_COOKIE, saveBrand } from "@/lib/brand";
import { getMeta, install, listSkins, presignZip, removeSkin, rollback, setValues, TSKIN_PREFIX } from "@/lib/tskin";
import { getT } from "@/i18n/server";

// 관리 > 사이트 > 템플릿 스킨(관리자만): 올리기 서명, 설치(검사), 설정 값, 되돌리기, 지우기, 미리보기
export async function GET() {
  const g = await adminGuard({ write: false, adminOnly: true }); if (g.err) return g.err;
  return NextResponse.json({ skins: await listSkins() });
}

export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { action?: string; key?: string; id?: string; ver?: string; values?: Record<string, unknown>; skin?: string | null };
  switch (b.action) {
    case "presign": return NextResponse.json(await presignZip());
    case "install": {
      const r = await install(String(b.key ?? ""), g.c!.user.sub);
      return r.ok ? NextResponse.json({ ok: true, meta: r.meta }) : NextResponse.json({ error: t("apiAdminTskins.theSkinCheckFound"), problems: r.problems }, { status: 422 });
    }
    case "values": {
      const m = await getMeta(String(b.id ?? ""));
      if (!m) return bad(t("apiAdminTskins.couldntFindTheSkin"), 404);
      const v: Record<string, string | boolean> = {};
      for (const d of m.settings) {
        const x = b.values?.[d.key];
        if (x === undefined) continue;
        if (d.type === "toggle") v[d.key] = !!x;
        else if (d.type === "color") { if (/^#[0-9a-fA-F]{6}$/.test(String(x))) v[d.key] = String(x); }
        else if (d.type === "select") { if (d.options?.includes(String(x))) v[d.key] = String(x); }
        else v[d.key] = String(x).slice(0, 200);
      }
      await setValues(m.id, v);
      return NextResponse.json({ ok: true, values: v });
    }
    case "rollback": return (await rollback(String(b.id ?? ""), String(b.ver ?? ""))) ? NextResponse.json({ ok: true }) : bad(t("apiAdminTskins.couldntFindThatVersion"));
    case "remove": {
      const id = String(b.id ?? "");
      const brand = await getBrand();
      if (brand.skin === `${TSKIN_PREFIX}${id}`) await saveBrand({ ...brand, skin: "default" });
      await removeSkin(id);
      return NextResponse.json({ ok: true });
    }
    case "preview": {
      const jar = await cookies();
      if (!b.skin) jar.delete(PREVIEW_COOKIE);
      else jar.set(PREVIEW_COOKIE, String(b.skin), { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 3600 });
      return NextResponse.json({ ok: true });
    }
  }
  return fail("err.unknownAction");
}
