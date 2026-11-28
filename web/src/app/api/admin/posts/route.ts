import { NextResponse } from "next/server";
import { deletePost, getPostAny, savePost, SLUG_RE, type PostInput } from "@/lib/admin";
import { adminGuard, bad } from "@/lib/auth/guard";
import { getCategories } from "@/lib/db";
import type { Photo, Post } from "@/lib/types";
import { getT } from "@/i18n/server";

type Body = Partial<PostInput> & { isNew?: boolean };

const okKey = (k: unknown) => typeof k === "string" && /^(media\/[a-f0-9]{16}|sample\/[a-z0-9-]+\.jpg)$/.test(k);
function cleanPhotos(v: unknown): Record<string, Photo> {
  const out: Record<string, Photo> = {};
  if (!v || typeof v !== "object") return out;
  for (const [id, p] of Object.entries(v as Record<string, Photo>).slice(0, 200)) {
    if (!/^\d{2,3}$/.test(id) || !okKey(p?.key)) continue;
    out[id] = { key: p.key, w: Number(p.w) || 0, h: Number(p.h) || 0, cap: String(p.cap ?? "").slice(0, 120), exif: String(p.exif ?? "").slice(0, 120), showExif: !!p.showExif };
  }
  return out;
}
function cleanFiles(v: unknown): Post["files"] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 50).filter((f) => typeof f?.key === "string" && /^files\/[a-f0-9]{16}\//.test(f.key))
    .map((f) => ({ name: String(f.name).slice(0, 120), size: String(f.size).slice(0, 20), type: String(f.type).slice(0, 10), key: String(f.key) }));
}

// 연재 이름(40자)과 화(1~999). 이름이 비면 연재가 아니다
const seriesOf = (name: unknown, no: unknown) => { const s = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 40); const n = Math.round(Number(no)); return s ? { series: s, seriesNo: n >= 1 && n <= 999 ? n : 1 } : {}; };

// 블로그 글 저장(새로 쓰기·고치기)
export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard(); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as Body;
  const slug = String(b.slug ?? "").trim();
  const title = String(b.title ?? "").trim();
  if (!SLUG_RE.test(slug)) return bad(t("apiAdminBoards.addressesAre264"));
  if (!title) return bad(t("apiAdminPosts.pleaseWriteATitle"));
  if (title.length > 120) return bad(t("apiAdminPosts.titlesCanBeUp"));
  const cats = await getCategories();
  if (!cats.some((c) => c.id === b.category)) return bad(t("apiAdminPosts.chooseACategory"));
  const status = b.status === "draft" ? "draft" : "published";
  const publishedAt = b.publishedAt && !Number.isNaN(Date.parse(b.publishedAt)) ? new Date(b.publishedAt).toISOString() : new Date().toISOString();
  const isNew = !!b.isNew;
  if (isNew && (await getPostAny(slug))) return bad(t("apiAdminPosts.thatAddressIsAlready"));
  if (!isNew && !(await getPostAny(slug))) return bad(t("apiAdminPosts.couldntFindThePost"), 404);
  await savePost({
    slug, title, category: String(b.category), excerpt: String(b.excerpt ?? "").trim().slice(0, 200), body: String(b.body ?? ""),
    status, publishedAt, obsidian: !!b.obsidian, photos: cleanPhotos(b.photos), cover: b.cover && okKey(b.cover.key) ? { key: b.cover.key, w: Number(b.cover.w) || 0, h: Number(b.cover.h) || 0 } : undefined, files: cleanFiles(b.files), youtube: b.youtube,
    seoTitle: String(b.seoTitle ?? "").trim().slice(0, 80) || undefined, seoDescription: String(b.seoDescription ?? "").trim().slice(0, 200) || undefined, noindex: !!b.noindex,
    ...seriesOf(b.series, b.seriesNo),
  }, isNew, g.c!.user.sub);
  return NextResponse.json({ ok: true, url: `/posts/${slug}` });
}

// 글 지우기(댓글도 함께)
export async function DELETE(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard(); if (g.err) return g.err;
  const { slug } = (await req.json().catch(() => ({}))) as { slug?: string };
  if (!slug || !(await getPostAny(slug))) return bad(t("apiAdminPosts.couldntFindThePost2"), 404);
  await deletePost(slug);
  return NextResponse.json({ ok: true });
}
