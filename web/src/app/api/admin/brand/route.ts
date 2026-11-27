import { NextResponse } from "next/server";
import { GetCommand } from "@aws-sdk/lib-dynamodb";
import { adminGuard, bad } from "@/lib/auth/guard";
import { ddb, TABLE } from "@/lib/aws";
import { getBrand, saveBrand, type Brand, type BrandLogo } from "@/lib/brand";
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
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { name?: string; description?: string; about?: string; operator?: string; contact?: string; privacyEffective?: string; since?: number | string; logo?: { type?: string; text?: string; media?: string } | null; favicon?: string | null; skin?: string; accent?: string | null; accentDark?: string | null };
  const prev = await getBrand();
  const next: Brand = { ...prev };
  const text = (v: unknown, max: number, label: string) => { const t = String(v ?? "").trim(); if (t.length > max) throw new Error(`${label}은(는) ${max}자까지 쓸 수 있어요.`); return t || undefined; };
  try {
    if (b.name !== undefined) next.name = text(b.name, 30, "사이트 이름");
    if (b.description !== undefined) next.description = text(b.description, 120, "한 줄 설명");
    if (b.about !== undefined) next.about = text(b.about, 300, "첫 화면 소개");
    if (b.operator !== undefined) next.operator = text(b.operator, 30, "운영자 이름");
    if (b.contact !== undefined) { const c = text(b.contact, 120, "연락처 메일"); if (c && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) throw new Error("연락처는 메일 주소로 써 주세요."); next.contact = c; }
    if (b.privacyEffective !== undefined) { const d = text(b.privacyEffective, 10, "시행일"); if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error("시행일은 YYYY-MM-DD로 써 주세요."); next.privacyEffective = d; }
    if (b.since !== undefined) { const y = Number(b.since) || 0; if (y && (y < 1990 || y > 2100)) throw new Error("시작 연도를 확인해 주세요."); next.since = y || undefined; }
  } catch (e) { return bad((e as Error).message); }
  if (b.logo !== undefined) {
    if (b.logo === null) delete next.logo;
    else if (b.logo.type === "text") { const t = String(b.logo.text ?? "").trim(); if (!t || t.length > 20) return bad("글자 로고는 1~20자로 써 주세요."); next.logo = { type: "text", text: t }; }
    else if (b.logo.type === "skin") { if (!siteSkin?.Logo) return bad("이 스킨에는 그림 로고가 없어요."); next.logo = { type: "skin" }; }
    else if (b.logo.type === "image") { const m = await media(b.logo.media); if (!m) return bad("로고 사진이 아직 준비되지 않았어요."); next.logo = { type: "image", ...m } as BrandLogo; }
    else return bad("로고 종류를 알 수 없어요.");
  }
  if (b.favicon !== undefined) {
    if (b.favicon === null) delete next.favicon;
    else { const m = await media(b.favicon); if (!m) return bad("파비콘 사진이 아직 준비되지 않았어요."); next.favicon = { key: m.key }; }
  }
  if (b.skin !== undefined) {
    const sk = String(b.skin);
    if (sk !== "default" && sk !== siteSkin?.id && !(sk.startsWith(TSKIN_PREFIX) && (await getMeta(sk.slice(TSKIN_PREFIX.length))))) return bad("스킨을 골라 주세요.");
    next.skin = sk;
  }
  for (const k of ["accent", "accentDark"] as const) {
    const v = b[k];
    if (v === undefined) continue;
    if (v === null || v === "") delete next[k];
    else if (!COLOR.test(v)) return bad("색은 #RRGGBB 형식으로 골라 주세요.");
    else next[k] = v;
  }
  for (const k of Object.keys(next) as (keyof Brand)[]) if (next[k] === undefined) delete next[k];
  await saveBrand(next);
  return NextResponse.json({ ok: true, brand: next });
}
