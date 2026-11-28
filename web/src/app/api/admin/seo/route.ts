import { NextResponse } from "next/server";
import { GetCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "@/lib/aws";
import { adminGuard, bad } from "@/lib/auth/guard";
import { cleanVerification, getSeo, saveSeo, type SeoSettings } from "@/lib/seo";
import { getT } from "@/i18n/server";

// 관리 > SEO 저장(관리자만)
export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const s: SeoSettings = { ...(await getSeo()) };
  for (const k of ["google", "naver", "bing"] as const) {
    if (b[k] === undefined) continue;
    const raw = String(b[k] ?? "").trim();
    const v = cleanVerification(raw);
    if (raw && !v) return bad(t("apiAdminSeo.badCode", { engine: k === "google" ? "Google" : k === "naver" ? t("apiAdminSeo.naver") : "Bing" }));
    s[k] = v;
  }
  if (b.description !== undefined) s.description = String(b.description ?? "").trim().slice(0, 200) || undefined;
  if (b.noindex !== undefined) s.noindex = !!b.noindex;
  if (b.ogImage === null) s.ogImage = undefined;
  else if (typeof b.ogImage === "string") {
    const id = b.ogImage;
    if (!/^[a-f0-9]{16}$/.test(id)) return bad(t("apiAdminSeo.couldntFindThePhoto"));
    const m = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `MEDIA#${id}`, SK: "META" } }))).Item;
    if (!m || m.status !== "ready") return bad(t("apiAdminSeo.thePhotoIsntReady"));
    s.ogImage = { key: `media/${id}`, w: Number(m.w) || 1200, h: Number(m.h) || 630 };
  }
  await saveSeo(s);
  return NextResponse.json({ ok: true, seo: s });
}
