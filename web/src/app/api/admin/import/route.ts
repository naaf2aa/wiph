import { NextResponse } from "next/server";
import { adminGuard, bad, fail } from "@/lib/auth/guard";
import { getPostAny, savePost } from "@/lib/admin";
import { countAi } from "@/lib/ai";
import { getCategories } from "@/lib/db";
import { importUrl } from "@/lib/importer";
import { addPhotoEvidence, addTextEvidence, EVIDENCE_MAX, listEvidence, TEXT_MAX } from "@/lib/work";
import type { Photo } from "@/lib/types";
import { toLocalInput, type Zone } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

// 관리 > 가져오기. url: 웹 주소의 글을 읽어 마크다운과 사진(변환 중)을 돌려준다.
// save: 가져온 글(웹 주소, Obsidian 노트)을 임시 글이나 AI 작성 자료로 저장한다.
type SaveItem = { title?: string; markdown?: string; photos?: Record<string, Photo>; source?: string; siteName?: string; canonical?: boolean; date?: string };

const cleanPhotos = (v: unknown): Record<string, Photo> => {
  const out: Record<string, Photo> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, p] of Object.entries(v as Record<string, Photo>).slice(0, 60)) {
    if (!/^\d{2,3}$/.test(k) || typeof p?.key !== "string" || !/^media\/[a-f0-9]{16}$/.test(p.key)) continue;
    out[k] = { key: p.key, w: Number(p.w) || 0, h: Number(p.h) || 0, exif: String(p.exif ?? "").slice(0, 120) };
  }
  return out;
};
const stamp = (z: Zone) => { const k = toLocalInput(z, Date.now()); return `${k.slice(0, 10).replace(/-/g, "")}-${k.slice(11, 16).replace(":", "")}`; };

export async function POST(req: Request) {
  const t = await getT("admin");
  const z = await getZone();
  const g = await adminGuard({ write: true }); if (g.err) return g.err;
  const sub = g.c!.user.sub;
  const b = (await req.json().catch(() => ({}))) as { action?: string; url?: string; dest?: string; category?: string; items?: SaveItem[] };
  if (b.action === "url") {
    try { return NextResponse.json(await importUrl(String(b.url ?? ""), sub)); }
    catch (e) { return bad((e as Error).message || t("apiAdminImport.couldntImport")); }
  }
  if (b.action === "save") {
    const items = (b.items ?? []).slice(0, 50);
    if (!items.length) return bad(t("apiAdminImport.nothingToImport"));
    const out: { title: string; slug?: string; error?: string }[] = [];
    if (b.dest === "evidence") {
      const have = (await listEvidence(sub)).length;
      let left = EVIDENCE_MAX - have;
      for (const it of items) {
        const title = String(it.title ?? t("apiAdminImport.importedPost")).slice(0, 120);
        const photos = cleanPhotos(it.photos);
        const need = 1 + Object.keys(photos).length;
        if (left < need) { out.push({ title, error: t("apiAdminImport.theLibraryIsFull") }); continue; }
        let text = String(it.markdown ?? "").replace(/!\[\]\(photo:(\d{2,3})\)/g, "[사진 $1]"); // AI 자료 표기 i18n-ok
        if (it.source) text = t("apiAdminImport.source", { source: it.source, text });
        if (text.length > TEXT_MAX) text = text.slice(0, TEXT_MAX);
        await addTextEvidence(sub, "text", title, text);
        for (const [n, p] of Object.entries(photos)) await addPhotoEvidence(sub, t("apiAdminImport.photos", { title, n }), p);
        left -= need;
        out.push({ title });
      }
      await countAi("importEvidence", out.filter((x) => !x.error).length);
      return NextResponse.json({ ok: true, results: out });
    }
    const cats = await getCategories();
    const category = cats.find((c) => c.id === b.category)?.id;
    if (!category) return bad(t("apiAdminImport.chooseACategory"));
    let i = 0;
    for (const it of items) {
      const title = String(it.title ?? "").trim().slice(0, 80) || t("apiAdminImport.importedPost");
      const body = String(it.markdown ?? "").slice(0, 200_000);
      if (!body.trim()) { out.push({ title, error: t("apiAdminImport.theContentIsEmpty") }); continue; }
      let slug = `post-${stamp(z)}-${(++i).toString().padStart(2, "0")}`;
      for (let k = 2; await getPostAny(slug); k++) slug = `post-${stamp(z)}-${i.toString().padStart(2, "0")}-${k}`;
      const date = it.date && !Number.isNaN(Date.parse(it.date)) ? new Date(it.date).toISOString() : new Date().toISOString();
      let src: { url: string; name?: string; canonical?: boolean } | undefined;
      try { src = it.source ? { url: new URL(it.source).href, ...(it.siteName ? { name: String(it.siteName).slice(0, 60) } : {}), canonical: !!it.canonical } : undefined; } catch { src = undefined; }
      await savePost({ slug, title, category, excerpt: "", body, status: "draft", publishedAt: date, photos: cleanPhotos(it.photos), ...(src ? { source: src } : {}) } as Parameters<typeof savePost>[0], true, sub);
      out.push({ title, slug });
    }
    return NextResponse.json({ ok: true, results: out });
  }
  return fail("err.unknownAction");
}
