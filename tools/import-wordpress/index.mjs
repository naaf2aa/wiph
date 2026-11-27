#!/usr/bin/env node
/* 워드프레스 → 블로그 백업 JSON
   사용: node tools/import-wordpress/index.mjs <워드프레스 내보내기.xml> [출력.json]
   워드프레스 관리 화면 > 도구 > 내보내기 > "모든 콘텐츠"로 받은 XML을 넣는다.
   만든 JSON은 블로그 관리 > 백업 > "백업으로 되돌리기"로 넣는다.
   - 글(post)과 카테고리를 옮긴다. 공개 글은 공개, 나머지는 임시 저장으로 넣는다.
   - 본문 HTML은 마크다운으로 바꾼다. 워드프레스 이미지는 사이트 보안 정책상 바로 보이지 않으므로 원본 주소 링크로 남긴다.
   - 댓글, 고정 페이지, 첨부 파일은 옮기지 않는다(댓글 작성자는 이 사이트 회원이 아니다). */
import { readFileSync, writeFileSync } from "node:fs";
import { XMLParser } from "fast-xml-parser";
import TurndownService from "turndown";

const [, , input, output = "wordpress-import.json"] = process.argv;
if (!input) { console.error("사용: node tools/import-wordpress/index.mjs <내보내기.xml> [출력.json]"); process.exit(1); }

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", cdataPropName: false, parseTagValue: false, trimValues: false, isArray: (n) => ["item", "category", "wp:category", "wp:postmeta"].includes(n) });
const doc = xml.parse(readFileSync(input, "utf8"));
const ch = doc?.rss?.channel;
if (!ch) { console.error("워드프레스 내보내기(WXR) 파일이 아니에요."); process.exit(1); }

const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-" });
td.addRule("img", { filter: "img", replacement: (_c, n) => { const src = n.getAttribute("src") || ""; const alt = (n.getAttribute("alt") || "이미지").replace(/[[\]]/g, ""); return src ? `[사진: ${alt}](${src})` : ""; } });
td.remove(["script", "style", "iframe", "noscript"]);

const txt = (v) => (v == null ? "" : typeof v === "object" ? String(v["#text"] ?? "") : String(v)).trim();
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const slugOf = (raw, fallback) => { const s = decode(txt(raw)).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 64); return SLUG_RE.test(s) ? s : fallback; };
const pad4 = (n) => String(n).padStart(4, "0");
const iso = (gmt, local) => { const g = txt(gmt); if (g && !g.startsWith("0000")) return new Date(g.replace(" ", "T") + "Z").toISOString(); const l = txt(local); return l && !l.startsWith("0000") ? new Date(l.replace(" ", "T") + "+09:00").toISOString() : new Date().toISOString(); };

// 카테고리
const cats = new Map(); // nicename → id
const items = [];
let order = 100;
for (const c of ch["wp:category"] ?? []) {
  const nice = txt(c["wp:category_nicename"]);
  if (!nice || nice === "uncategorized") continue;
  cats.set(nice, slugOf(nice, `wp-cat-${cats.size + 1}`));
}
for (const c of ch["wp:category"] ?? []) {
  const nice = txt(c["wp:category_nicename"]); const id = cats.get(nice); if (!id) continue;
  const parent = cats.get(txt(c["wp:category_parent"]));
  const cat = { id, name: txt(c["wp:cat_name"]) || id, order: order++, ...(parent ? { parent } : {}) };
  items.push({ PK: `CAT#${id}`, SK: "META", GSI1PK: "CATS", GSI1SK: `${pad4(cat.order)}#${id}`, ...cat });
}
const fallbackCat = "wordpress";
let usedFallback = false;

// 글
const seen = new Set();
let posts = 0, drafts = 0, skipped = 0;
for (const it of ch.item ?? []) {
  if (txt(it["wp:post_type"]) !== "post") { skipped++; continue; }
  const status = txt(it["wp:status"]);
  if (status === "trash" || status === "auto-draft" || status === "inherit") { skipped++; continue; }
  let slug = slugOf(it["wp:post_name"], `wp-${txt(it["wp:post_id"])}`);
  while (seen.has(slug)) slug = `${slug}-2`.slice(0, 64);
  seen.add(slug);
  const catNice = (it.category ?? []).filter((c) => c?.["@domain"] === "category").map((c) => c["@nicename"]).find((n) => cats.has(n));
  const category = catNice ? cats.get(catNice) : (usedFallback = true, fallbackCat);
  const body = td.turndown(txt(it["content:encoded"]).replace(/<!--\s*\/?wp:[^>]*-->/g, "")).trim();
  const published = status === "publish";
  const publishedAt = iso(it["wp:post_date_gmt"], it["wp:post_date"]);
  const excerpt = td.turndown(txt(it["excerpt:encoded"])).replace(/\s+/g, " ").trim().slice(0, 200);
  items.push({
    PK: `POST#${slug}`, SK: "META", GSI1PK: `CATPOSTS#${category}`, GSI1SK: `${publishedAt}#${slug}`,
    slug, title: txt(it.title) || "(제목 없음)", category, excerpt, body, status: published ? "published" : "draft",
    publishedAt, createdAt: publishedAt, updatedAt: new Date().toISOString(), photos: {}, obsidian: false,
  });
  published ? posts++ : drafts++;
}
if (usedFallback) items.push({ PK: `CAT#${fallbackCat}`, SK: "META", GSI1PK: "CATS", GSI1SK: `${pad4(order)}#${fallbackCat}`, id: fallbackCat, name: "워드프레스", order });

const out = { format: "blog-backup", version: 1, exportedAt: new Date().toISOString(), site: { name: txt(ch.title), domain: txt(ch.link).replace(/^https?:\/\//, "") }, count: items.length, items };
writeFileSync(output, JSON.stringify(out, null, 1));
console.log(`${output}: 공개 글 ${posts}개, 임시 저장 ${drafts}개, 카테고리 ${cats.size + (usedFallback ? 1 : 0)}개 (그 밖에 ${skipped}개 건너뜀)`);
