import "server-only";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { REGION, SITE_URL } from "./aws";
import { getCategories, getPosts } from "./db";
import { photoSrc } from "./media";
import type { Category, Post } from "./types";
import { site } from "@/site";
import { offsetStr, toLocalInput, type Zone } from "./zone";
import { getZone } from "./zone-server";

/* Obsidian 볼트 내보내기: "Obsidian에도 기록"을 켠 발행 글을 마크다운으로 S3 export/<site.vault.folder>/에 둔다.
   Mac(launchd)이 매일 이 폴더를 볼트의 같은 이름 폴더로 받아 간다(scripts/vault-sync.sh). 방향은 사이트 → 볼트뿐.
   시각은 사이트에 기록된 작성·발행·수정 시각(KST)을 그대로 쓴다. */
const s3 = new S3Client({ region: REGION });
const BUCKET = process.env.MEDIA_BUCKET ?? "";
const PREFIX = `export/${site.vault.folder}/`;

/** 2026-11-19 14:30 +09:00(사이트 시간대) */
const stamp = (iso: string, z: Zone) => `${toLocalInput(z, iso).replace("T", " ")} ${offsetStr(z, iso)}`;
const yaml = (s: string) => JSON.stringify(s); // 따옴표·특수문자 안전

export function fileName(p: Post, z: Zone): string {
  const title = p.title.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${stamp(p.publishedAt, z).slice(0, 10)} ${title}.md`;
}

export function toMarkdown(p: Post, cats: Category[], z: Zone): string {
  const cat = cats.find((c) => c.id === p.category);
  const parent = cat?.parent ? cats.find((c) => c.id === cat.parent) : undefined;
  const photo = (id: string) => {
    const ph = p.photos?.[id];
    if (!ph) return "";
    const src = `${SITE_URL}${photoSrc(ph)}`;
    const cap = [ph.cap, ph.showExif ? ph.exif : ""].filter(Boolean).join(" · ");
    return `![${(ph.cap ?? "").replace(/[[\]]/g, "")}](${src})${cap ? `\n*${cap}*` : ""}\n`;
  };
  const body = p.body.replace(/^!\[\]\(photo:(\w+)\)\s*$/gm, (_, id: string) => photo(id));
  const files = (p.files ?? []).filter((f) => f.key).map((f) => `- [${f.name}](${SITE_URL}/${f.key}) (${f.type} · ${f.size})`);
  return [
    "---",
    `title: ${yaml(p.title)}`,
    `category: ${yaml(parent ? `${parent.name}/${cat?.name}` : cat?.name ?? p.category)}`,
    `created: ${stamp(p.createdAt, z)}`,
    `published: ${stamp(p.publishedAt, z)}`,
    `updated: ${stamp(p.updatedAt, z)}`,
    `url: ${SITE_URL}/posts/${p.slug}`,
    `source: ${site.domain}`,
    "---",
    `# ${p.title}`,
    "",
    body.trim(),
    ...(files.length ? ["", "## 첨부 파일", ...files] : []), // Obsidian 내보내기(운영자 볼트) i18n-ok
    "",
  ].join("\n");
}

type Manifest = Record<string, { file: string; updatedAt: string }>;

export async function exportToVault(): Promise<{ written: number; removed: number; total: number }> {
  const z = await getZone();
  const cats = await getCategories();
  const posts = (await Promise.all(cats.filter((c) => !c.parent).map((c) => getPosts(c.id, cats)))).flat().filter((p) => p.obsidian);
  let manifest: Manifest = {};
  try {
    const r = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: `${PREFIX}.manifest.json` }));
    manifest = JSON.parse(await r.Body!.transformToString());
  } catch { /* 처음 */ }
  const next: Manifest = {};
  let written = 0, removed = 0;
  for (const p of posts) {
    const file = fileName(p, z);
    const prev = manifest[p.slug];
    next[p.slug] = { file, updatedAt: p.updatedAt };
    if (prev && prev.file === file && prev.updatedAt === p.updatedAt) continue;
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: PREFIX + file, Body: toMarkdown(p, cats, z), ContentType: "text/markdown; charset=utf-8" }));
    written++;
    if (prev && prev.file !== file) { await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: PREFIX + prev.file })); removed++; }
  }
  // 지웠거나 "Obsidian에도 기록"을 끈 글은 볼트에서도 뺀다
  for (const [slug, m] of Object.entries(manifest)) {
    if (!next[slug]) { await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: PREFIX + m.file })); removed++; }
  }
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: `${PREFIX}.manifest.json`, Body: JSON.stringify(next, null, 1), ContentType: "application/json" }));
  return { written, removed, total: posts.length };
}
