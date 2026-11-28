import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { randomBytes } from "node:crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import TurndownService from "turndown";
import { ddb, REGION, TABLE } from "./aws";
import { getT } from "@/i18n/server";

/* 관리 > 가져오기: 웹 주소의 글을 가져온다.
   - 서버가 주소를 읽고(내부망·사설 주소는 막는다), 본문만 골라(Readability) 마크다운으로 바꾼다.
   - 본문 사진은 서버가 받아 originals/에 넣고 MEDIA 항목을 만든다. 사진 Lambda가 웹용으로 바꾸면 화면이 기다렸다 쓴다.
   - 네이버 블로그는 본문이 안쪽 프레임(mainFrame)에 있어 한 번 더 따라간다. */
const s3 = new S3Client({ region: REGION });
const BUCKET = process.env.MEDIA_BUCKET ?? "";
const UA = "Mozilla/5.0 (compatible; WIP-Import/1.0)";
const HTML_MAX = 4 * 1024 * 1024, IMG_MAX = 15 * 1024 * 1024, IMG_COUNT = 20;
const IMG_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function privateIp(ip: string): boolean {
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb");
}
async function checkUrl(raw: string): Promise<URL> {
  const t = await getT("public");
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error(t("importer.theAddressFormatIsnt")); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error(t("importer.onlyHttpSAddresses"));
  if (u.port && !["80", "443"].includes(u.port)) throw new Error(t("importer.thisAddressCantBe"));
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error(t("importer.thisAddressCantBe"));
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => { throw new Error(t("importer.couldntFindTheAddress")); });
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error(t("importer.thisAddressCantBe"));
  return u;
}
/** 리디렉션을 직접 따라가며 매번 주소를 다시 확인한다 */
async function safeFetch(raw: string, accept: string, max: number): Promise<{ url: string; type: string; body: Buffer }> {
  const t = await getT("public");
  let url = raw;
  for (let i = 0; i < 5; i++) {
    const u = await checkUrl(url);
    const r = await fetch(u, { redirect: "manual", headers: { "user-agent": UA, accept, "accept-language": "ko,en;q=0.8" }, signal: AbortSignal.timeout(10_000) });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { url = new URL(r.headers.get("location")!, u).href; continue; }
    if (!r.ok) throw new Error(t("importer.couldntReadThePage", { status: r.status }));
    const len = Number(r.headers.get("content-length") ?? 0);
    if (len > max) throw new Error(t("importer.itsTooLargeTo"));
    const reader = r.body?.getReader(); const parts: Uint8Array[] = []; let n = 0;
    while (reader) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > max) { await reader.cancel(); throw new Error(t("importer.itsTooLargeTo")); } parts.push(value); }
    return { url: u.href, type: (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase(), body: Buffer.concat(parts) };
  }
  throw new Error(t("importer.theAddressRedirectsToo"));
}
function decode(buf: Buffer, type: string): string {
  const head = buf.subarray(0, 2048).toString("latin1");
  const cs = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? "utf-8";
  try { return new TextDecoder(cs.toLowerCase() === "ks_c_5601-1987" ? "euc-kr" : cs).decode(buf); } catch { return buf.toString("utf8"); }
}

/** 사진 한 장을 받아 originals/에 넣는다(사진 Lambda가 웹용으로 바꾼다). 돌려주는 값: MEDIA id */
async function importImage(src: string, by: string): Promise<string | null> {
  try {
    const r = await safeFetch(src, "image/avif,image/webp,image/jpeg,image/png,*/*;q=0.5", IMG_MAX);
    const ext = IMG_TYPES[r.type];
    if (!ext || r.body.length < 2048) return null;
    const id = randomBytes(8).toString("hex"), key = `originals/${id}/import.${ext}`;
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `MEDIA#${id}`, SK: "META", status: "uploading", name: `import.${ext}`, original: key, createdAt: new Date().toISOString(), by } }));
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: r.body, ContentType: r.type }));
    return id;
  } catch { return null; }
}

const ytId = (src: string) => /(?:youtube(?:-nocookie)?\.com\/embed\/|youtu\.be\/)([\w-]{6,20})/.exec(src)?.[1];

export type Imported = { title: string; markdown: string; excerpt: string; source: string; siteName?: string; published?: string; photos: { num: string; id: string }[]; skipped: number };

export async function importUrl(raw: string, by: string): Promise<Imported> {
  const t = await getT("public");
  let page = await safeFetch(raw.trim(), "text/html,application/xhtml+xml", HTML_MAX);
  if (!/html|xml/.test(page.type)) throw new Error(t("importer.itIsntAWeb"));
  let html = decode(page.body, page.type);
  // 네이버 블로그: 본문은 mainFrame 안쪽에 있다
  const frame = /<iframe[^>]+id=["']mainFrame["'][^>]+src=["']([^"']+)["']/i.exec(html)?.[1];
  if (frame) { page = await safeFetch(new URL(frame, page.url).href, "text/html", HTML_MAX); html = decode(page.body, page.type); }

  const { document } = parseHTML(html);
  const base = page.url;
  const meta = (sel: string) => document.querySelector(sel)?.getAttribute("content") ?? undefined;
  const published = meta('meta[property="article:published_time"]') ?? meta('meta[name="date"]');
  const siteName = meta('meta[property="og:site_name"]');
  const article = new Readability(document as unknown as Document, { charThreshold: 200 }).parse();
  if (!article?.content) throw new Error(t("importer.couldntFindTheMain"));

  const { document: doc } = parseHTML(`<!doctype html><html><body>${article.content}</body></html>`);
  // 사진: 지연 로딩 주소까지 보고 절대 주소로. 20장까지 받는다
  const imgs = [...doc.querySelectorAll("img")] as unknown as HTMLImageElement[];
  const jobs: { el: HTMLImageElement; src: string; num: string }[] = [];
  let skipped = 0;
  for (const el of imgs) {
    const s = el.getAttribute("data-src") || el.getAttribute("data-lazy-src") || el.getAttribute("data-original") || el.getAttribute("src") || (el.getAttribute("srcset") ?? "").split(/\s+/)[0];
    let abs = "";
    try { abs = s ? new URL(s, base).href : ""; } catch { /* 깨진 주소 */ }
    if (!abs || abs.startsWith("data:") || jobs.length >= IMG_COUNT) { el.remove(); if (abs) skipped++; continue; }
    jobs.push({ el, src: abs, num: String(jobs.length + 1).padStart(2, "0") });
  }
  const ids = await Promise.all(jobs.map((j) => importImage(j.src, by)));
  const photos: Imported["photos"] = [];
  jobs.forEach((j, i) => {
    const id = ids[i];
    if (!id) { skipped++; j.el.remove(); return; }
    photos.push({ num: j.num, id });
    const p = doc.createElement("p"); p.textContent = `PHOTOMARK${j.num}`;
    (j.el.closest("figure") ?? j.el.closest("picture") ?? j.el).replaceWith(p);
  });
  // 유튜브 프레임 → 주소 한 줄(본문에서 영상으로 보인다)
  for (const f of [...doc.querySelectorAll("iframe")] as unknown as HTMLIFrameElement[]) {
    const id = ytId(f.getAttribute("src") ?? "");
    if (id) { const p = doc.createElement("p"); p.textContent = `https://youtu.be/${id}`; f.replaceWith(p); } else f.remove();
  }
  const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*" });
  td.remove(["script", "style", "noscript", "form", "button"] as never);
  // 본문 제목 단계: h1은 쓰지 않으므로 ##부터
  td.addRule("h1", { filter: "h1", replacement: (c) => `\n\n## ${c.trim()}\n\n` });
  td.addRule("pre", { filter: (n) => n.nodeName === "PRE", replacement: (_c, n) => `\n\n\`\`\`\n${(n.textContent ?? "").replace(/\n+$/, "")}\n\`\`\`\n\n` });
  let md = td.turndown(doc.body.innerHTML);
  md = md.replace(/^PHOTOMARK(\d{2})$/gm, "![](photo:$1)").replace(/\n{3,}/g, "\n\n").trim();
  const title = (article.title || meta('meta[property="og:title"]') || t("importer.importedPost")).trim().slice(0, 80);
  return { title, markdown: md, excerpt: (article.excerpt ?? "").trim().slice(0, 140), source: base, siteName: siteName ?? article.siteName ?? undefined, published, photos, skipped };
}
