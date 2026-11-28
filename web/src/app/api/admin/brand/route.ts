import { NextResponse } from "next/server";
import { GetCommand } from "@aws-sdk/lib-dynamodb";
import { adminGuard, bad } from "@/lib/auth/guard";
import { ddb, TABLE } from "@/lib/aws";
import { getBrand, saveBrand, validTz, type Brand, type BrandLogo } from "@/lib/brand";
import { isLang } from "@/i18n/core";
import { getT } from "@/i18n/server";
import { siteSkin } from "@/skins/site";
import { getMeta, TSKIN_PREFIX } from "@/lib/tskin";

// 관리 > 사이트 저장(관리자만). 빈 값은 설정 파일 값으로 돌아간다. 로고·파비콘은 올린 사진 번호로 받는다
const COLOR = /^#[0-9a-fA-F]{6}$/;
const media = async (id: unknown) => {
  if (typeof id !== "string" || !/^[a-f0-9]{16}$/.test(id)) return null;
  const m = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `MEDIA#${id}`, SK: "META" } }))).Item;
  return m?.status === "ready" ? { key: `media/${id}`, w: Number(m.w) || 0, h: Number(m.h) || 0 } : null;
};

export async function POST(req: Request) {
  const tt = await getT("admin");
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { name?: string; description?: string; about?: string; operator?: string; contact?: string; privacyEffective?: string; since?: number | string; logo?: { type?: string; text?: string; media?: string } | null; favicon?: string | null; skin?: string; accent?: string | null; accentDark?: string | null; lang?: string; timeZone?: string };
  const prev = await getBrand();
  const next: Brand = { ...prev };
  const text = (v: unknown, max: number, label: string) => { const t = String(v ?? "").trim(); if (t.length > max) throw new Error(tt("apiAdminBrand.canBeUpTo", { label, max })); return t || undefined; };
  try {
    if (b.name !== undefined) next.name = text(b.name, 30, tt("apiAdminBrand.siteName"));
    if (b.description !== undefined) next.description = text(b.description, 120, tt("apiAdminBrand.oneLineDescription"));
    if (b.about !== undefined) next.about = text(b.about, 300, tt("apiAdminBrand.homeIntro"));
    if (b.operator !== undefined) next.operator = text(b.operator, 30, tt("apiAdminBrand.operatorName"));
    if (b.contact !== undefined) { const c = text(b.contact, 120, tt("apiAdminBrand.contactEmail")); if (c && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) throw new Error(tt("apiAdminBrand.useAnEmailAddress")); next.contact = c; }
    if (b.privacyEffective !== undefined) { const d = text(b.privacyEffective, 10, tt("apiAdminBrand.effectiveDate")); if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(tt("apiAdminBrand.writeTheEffectiveDate")); next.privacyEffective = d; }
    if (b.since !== undefined) { const y = Number(b.since) || 0; if (y && (y < 1990 || y > 2100)) throw new Error(tt("apiAdminBrand.pleaseCheckTheStart")); next.since = y || undefined; }
  } catch (e) { return bad((e as Error).message); }
  if (b.logo !== undefined) {
    if (b.logo === null) delete next.logo;
    else if (b.logo.type === "text") { const t = String(b.logo.text ?? "").trim(); if (!t || t.length > 20) return bad(tt("apiAdminBrand.use120Characters")); next.logo = { type: "text", text: t }; }
    else if (b.logo.type === "skin") { if (!siteSkin?.Logo) return bad(tt("apiAdminBrand.thisSkinHasNo")); next.logo = { type: "skin" }; }
    else if (b.logo.type === "image") { const m = await media(b.logo.media); if (!m) return bad(tt("apiAdminBrand.theLogoImageIsnt")); next.logo = { type: "image", ...m } as BrandLogo; }
    else return bad(tt("apiAdminBrand.unknownLogoType"));
  }
  if (b.favicon !== undefined) {
    if (b.favicon === null) delete next.favicon;
    else { const m = await media(b.favicon); if (!m) return bad(tt("apiAdminBrand.theFaviconImageIsnt")); next.favicon = { key: m.key }; }
  }
  if (b.skin !== undefined) {
    const sk = String(b.skin);
    if (sk !== "default" && sk !== siteSkin?.id && !(sk.startsWith(TSKIN_PREFIX) && (await getMeta(sk.slice(TSKIN_PREFIX.length))))) return bad(tt("apiAdminBrand.chooseASkin"));
    next.skin = sk;
  }
  for (const k of ["accent", "accentDark"] as const) {
    const v = b[k];
    if (v === undefined) continue;
    if (v === null || v === "") delete next[k];
    else if (!COLOR.test(v)) return bad(tt("apiAdminBrand.pickAColorIn"));
    else next[k] = v;
  }
  if (b.lang !== undefined || b.timeZone !== undefined) {
    const t = await getT("admin");
    if (b.lang !== undefined) { if (!isLang(b.lang)) return bad(t("site.langTz.badLang")); next.lang = b.lang; }
    if (b.timeZone !== undefined) { const z = validTz(b.timeZone); if (!z) return bad(t("site.langTz.badTz")); next.timeZone = z; }
  }
  for (const k of Object.keys(next) as (keyof Brand)[]) if (next[k] === undefined) delete next[k];
  await saveBrand(next);
  return NextResponse.json({ ok: true, brand: next });
}
