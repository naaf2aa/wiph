import "server-only";
import { DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { unzipSync } from "fflate";
import { Liquid, Tag, type Context, type Emitter, type TagToken, type TopLevelToken } from "liquidjs";
import { cmpVersion } from "@/changelog";
import { CORE } from "@/core";
import { ddb, REGION, TABLE } from "./aws";
import { bumpContent, memo } from "./content-cache";

/* 템플릿 스킨: Liquid 템플릿 + CSS + 그림·글꼴. 자바스크립트는 받지 않는다(허용한 것만 쓰는 방식).
   - 올리기: 관리자가 zip을 S3 skins/incoming/ 에 올리고 install()을 부른다. 검사를 통과하면 skins/<id>/<버전>/ 에 풀어 둔다.
   - DB: TSKIN#<id> / META { id, name, version, ver(폴더), author, core, settings, templates, history[], uploadedAt }
          TSKIN#<id> / VALUES { values }  관리자가 고른 설정 값. GSI1PK "TSKINS"로 목록
   - 화면: 관리 > 사이트에서 고르면 brand.skin = "t:<id>". 공통 틀(layout)과 있는 화면 템플릿(home·list·post·page)을 서버에서 그린다.
   - 보안: 올릴 때 금지 태그·속성·주소·CSS를 검사해 막고, 그릴 때 한 번 더 허용 목록으로 거른다(tskin-render.tsx). */
const s3 = new S3Client({ region: REGION });
const BUCKET = process.env.MEDIA_BUCKET ?? "";

export { TSKIN_PREFIX } from "./tskin-id";
export const TEMPLATES = ["layout", "home", "list", "post", "page"] as const;
export type TemplateName = (typeof TEMPLATES)[number];
export type SettingDef = { key: string; label: string; type: "color" | "select" | "text" | "toggle"; default?: string | boolean; options?: string[] };
export type TSkinMeta = {
  id: string; name: string; version: string; ver: string; author?: string; core?: string; description?: string;
  settings: SettingDef[]; templates: string[]; snippets: string[]; hasCss: boolean; preview?: string;
  history: { ver: string; version: string; at: string }[]; uploadedAt: string; size: number;
};

const LIMITS = { files: 120, total: 6 * 1024 * 1024, template: 200 * 1024, css: 300 * 1024, asset: 2 * 1024 * 1024 };
const ASSET_EXT: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", svg: "image/svg+xml", woff2: "font/woff2", woff: "font/woff" };
export const assetType = (path: string) => ASSET_EXT[path.split(".").pop()?.toLowerCase() ?? ""] ?? null;
const ID_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;

/* ── 검사 ── */
// 템플릿 원본에서 막는 것(그릴 때도 다시 거르지만, 올릴 때 알려 주어 고치게 한다)
const TEMPLATE_BANS: [RegExp, string][] = [
  [/<\s*script\b/i, "<script> 태그는 쓸 수 없어요. 동작은 data-wip 속성으로 붙여요."],
  [/<\s*(iframe|frame|frameset|object|embed|applet|base|meta|link|form|style|template|portal)\b/i, "이 태그는 쓸 수 없어요"],
  [/\son[a-z]+\s*=/i, "on… 속성(onclick 등)은 쓸 수 없어요. 동작은 data-wip 속성으로 붙여요."],
  [/(javascript|vbscript)\s*:/i, "javascript: 주소는 쓸 수 없어요."],
  [/\b(srcdoc|formaction)\s*=/i, "이 속성은 쓸 수 없어요"],
  [/\{%-?\s*(include|layout)\b/i, "{% include %}·{% layout %} 대신 {% render \"snippets/이름\" %}을 써요."],
];
const CSS_BANS: [RegExp, string][] = [
  [/@import/i, "@import는 쓸 수 없어요. CSS는 style.css 하나에 모아요."],
  [/expression\s*\(|behavior\s*:|-moz-binding|javascript\s*:|vbscript\s*:/i, "실행되는 CSS(expression, behavior 등)는 쓸 수 없어요."],
  [/<\s*\/\s*style/i, "</style>는 쓸 수 없어요."],
];
const SVG_BANS = /<\s*(script|foreignObject|iframe|object|embed)\b|\son[a-z]+\s*=|(javascript|vbscript)\s*:|xlink:href\s*=\s*["']?\s*(https?:|\/\/)/i;

export type Problem = { file: string; line?: number; msg: string };
const lineOf = (text: string, idx: number) => text.slice(0, idx).split("\n").length;

function checkTemplate(file: string, text: string, out: Problem[]) {
  for (const [re, msg] of TEMPLATE_BANS) { const m = re.exec(text); if (m) out.push({ file, line: lineOf(text, m.index), msg: msg === "이 태그는 쓸 수 없어요" ? `<${m[1]}> 태그는 쓸 수 없어요.` : msg }); }
}
/** CSS 검사 + url(assets/…)을 실제 주소로 바꾼다. 바깥 주소·data:(그림 제외)는 막는다 */
export function checkCss(file: string, css: string, base: string, out: Problem[]): string {
  for (const [re, msg] of CSS_BANS) { const m = re.exec(css); if (m) out.push({ file, line: lineOf(css, m.index), msg }); }
  return css.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (all, q: string, u: string, idx: number) => {
    const v = u.trim();
    if (/^data:image\/(png|jpeg|webp|gif|avif);/i.test(v)) return all;
    if (/^(https?:|\/\/|data:|\/)/i.test(v) || v.includes("..")) { out.push({ file, line: lineOf(css, idx), msg: `바깥 주소는 쓸 수 없어요: url(${v.slice(0, 60)}). 그림과 글꼴은 assets/ 폴더에 넣어요.` }); return "url()"; }
    const path = v.replace(/^\.\//, "");
    if (!path.startsWith("assets/") || !assetType(path)) { out.push({ file, line: lineOf(css, idx), msg: `assets/ 안의 그림·글꼴만 쓸 수 있어요: ${v.slice(0, 60)}` }); return "url()"; }
    return `url("${base}${path}")`;
  });
}

/* ── Liquid 엔진 ── */
// 기능 덩어리 태그: 그릴 때 <wip-slot name="…">로 바꾸고, React가 실제 기능으로 채운다
export const BLOCKS = ["content", "comments", "reactions", "follow", "save", "share", "series", "search_box", "account", "home_notice", "ad_end", "ad_mid", "files", "privacy_note"] as const;
export type BlockName = (typeof BLOCKS)[number];

function makeEngine(files: Record<string, string>) {
  const engine = new Liquid({
    outputEscape: "escape", // {{ }} 출력은 모두 이스케이프. HTML이 필요한 값(post.content 등)만 | raw
    ownPropertyOnly: true, strictFilters: true, jsTruthy: false,
    parseLimit: 1_000_000, renderLimit: 1500, memoryLimit: 20_000_000,
    relativeReference: false, extname: ".liquid",
    fs: {
      readFileSync: (p: string) => { const k = norm(p); if (!(k in files)) throw new Error(`없는 조각: ${k}`); return files[k]; },
      readFile: async (p: string) => { const k = norm(p); if (!(k in files)) throw new Error(`없는 조각: ${k}`); return files[k]; },
      existsSync: (p: string) => norm(p) in files, exists: async (p: string) => norm(p) in files,
      resolve: (_root: string, file: string, ext: string) => (file.endsWith(ext) ? file : file + ext),
      contains: async () => true, sep: "/", dirname: (p: string) => p.split("/").slice(0, -1).join("/"),
    },
  });
  for (const name of BLOCKS) {
    engine.registerTag(name, class extends Tag {
      constructor(token: TagToken, rem: TopLevelToken[], liquid: Liquid) { super(token, rem, liquid); }
      *render(_ctx: Context, emitter: Emitter) { emitter.write(`<wip-slot name="${name}"></wip-slot>`); }
    });
  }
  return engine;
}
const norm = (p: string) => p.replace(/^\.?\/*/, "").replace(/\.liquid$/, "") + ".liquid";

/* ── 설치(올린 zip 검사 → 풀기) ── */
export async function install(zipKey: string, byAdmin: string): Promise<{ ok: true; meta: TSkinMeta } | { ok: false; problems: Problem[] }> {
  if (!/^skins\/incoming\/[a-f0-9]{16}\.zip$/.test(zipKey)) return { ok: false, problems: [{ file: "zip", msg: "올린 파일을 찾지 못했어요." }] };
  const obj = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: zipKey }));
  const bytes = await obj.Body!.transformToByteArray();
  let entries: Record<string, Uint8Array>;
  try { entries = unzipSync(bytes, { filter: (f) => !f.name.endsWith("/") && f.originalSize <= LIMITS.asset * 2 }); }
  catch { return { ok: false, problems: [{ file: "zip", msg: "zip 파일을 열지 못했어요." }] }; }
  // 폴더 하나로 감싼 zip이면 그 안을 기준으로
  const names = Object.keys(entries).filter((n) => !/(^|\/)(__MACOSX|\.DS_Store)/.test(n));
  const root = names.includes("skin.json") ? "" : (names.find((n) => /^[^/]+\/skin\.json$/.test(n))?.split("/")[0] ?? "") + "/";
  const files: Record<string, Uint8Array> = {};
  for (const n of names) if (n.startsWith(root === "/" ? "" : root)) files[n.slice(root === "/" ? 0 : root.length)] = entries[n];
  const problems: Problem[] = [];
  const dec = new TextDecoder("utf-8", { fatal: false });
  if (!files["skin.json"]) return { ok: false, problems: [{ file: "skin.json", msg: "skin.json이 없어요." }] };
  let manifest: { id?: string; name?: string; version?: string; author?: string; core?: string; description?: string; settings?: SettingDef[] };
  try { manifest = JSON.parse(dec.decode(files["skin.json"])); } catch { return { ok: false, problems: [{ file: "skin.json", msg: "JSON 형식이 아니에요." }] }; }
  const id = String(manifest.id ?? "").toLowerCase();
  if (!ID_RE.test(id)) problems.push({ file: "skin.json", msg: "id는 영문 소문자·숫자·하이픈 2~32자예요." });
  const name = String(manifest.name ?? "").trim().slice(0, 40);
  if (!name) problems.push({ file: "skin.json", msg: "name(스킨 이름)이 필요해요." });
  const version = String(manifest.version ?? "1.0.0").slice(0, 20);
  if (manifest.core && cmpVersion(CORE.version, String(manifest.core)) < 0) problems.push({ file: "skin.json", msg: `이 스킨은 WIPHCore ${manifest.core} 이상이 필요해요(지금 ${CORE.version}).` });
  const settings: SettingDef[] = (Array.isArray(manifest.settings) ? manifest.settings : []).slice(0, 30).filter((s) => /^[a-z][a-z0-9_]{0,31}$/.test(String(s?.key)) && ["color", "select", "text", "toggle"].includes(String(s?.type)))
    .map((s) => ({ key: s.key, label: String(s.label ?? s.key).slice(0, 40), type: s.type, default: typeof s.default === "boolean" ? s.default : String(s.default ?? "").slice(0, 200), ...(s.type === "select" ? { options: (s.options ?? []).slice(0, 20).map((o) => String(o).slice(0, 40)) } : {}) }));
  if (!files["layout.liquid"]) problems.push({ file: "layout.liquid", msg: "공통 틀(layout.liquid)이 필요해요." });

  const ver = `${Date.now().toString(36)}`;
  const base = `/skin-assets/${id}/${ver}/`;
  const text: Record<string, string> = {}; const assets: [string, Uint8Array, string][] = [];
  let total = 0, count = 0;
  for (const [path, data] of Object.entries(files)) {
    if (path === "skin.json") continue;
    count++; total += data.length;
    if (path.includes("..") || path.startsWith("/")) { problems.push({ file: path, msg: "파일 이름이 올바르지 않아요." }); continue; }
    if (/^([a-z]+|snippets\/[a-z0-9_-]+)\.liquid$/.test(path)) {
      const t = dec.decode(data);
      if (data.length > LIMITS.template) problems.push({ file: path, msg: "템플릿은 200KB까지예요." });
      const nm = path.replace(/\.liquid$/, "");
      if (!path.startsWith("snippets/") && !(TEMPLATES as readonly string[]).includes(nm)) { problems.push({ file: path, msg: `알 수 없는 화면이에요. ${TEMPLATES.join(", ")} 중 하나거나 snippets/ 안에 두세요.` }); continue; }
      checkTemplate(path, t, problems); text[nm] = t;
    } else if (path === "style.css") {
      if (data.length > LIMITS.css) problems.push({ file: path, msg: "style.css는 300KB까지예요." });
      text.__css = checkCss(path, dec.decode(data), base, problems);
    } else if (/^(assets\/[A-Za-z0-9._/-]+|preview\.(png|webp|jpg))$/.test(path) && assetType(path)) {
      if (data.length > LIMITS.asset) { problems.push({ file: path, msg: "그림·글꼴은 한 파일에 2MB까지예요." }); continue; }
      if (path.endsWith(".svg") && SVG_BANS.test(dec.decode(data))) { problems.push({ file: path, msg: "SVG 안에 스크립트·이벤트·바깥 주소가 있어요." }); continue; }
      assets.push([path, data, assetType(path)!]);
    } else if (!/(^|\/)(readme|license)(\.(md|txt))?$/i.test(path)) problems.push({ file: path, msg: "쓸 수 없는 파일이에요(템플릿·style.css·assets/·preview만)." });
  }
  if (count > LIMITS.files) problems.push({ file: "zip", msg: `파일은 ${LIMITS.files}개까지예요.` });
  if (total > LIMITS.total) problems.push({ file: "zip", msg: "스킨은 모두 합쳐 6MB까지예요." });
  // Liquid 문법 검사(조각 포함)
  const engine = makeEngine(Object.fromEntries(Object.entries(text).filter(([k]) => k !== "__css").map(([k, v]) => [`${k}.liquid`, v])));
  for (const [k, v] of Object.entries(text)) {
    if (k === "__css") continue;
    try { engine.parse(v, `${k}.liquid`); } catch (e) { const m = (e as Error).message; const ln = /line:(\d+)/.exec(m)?.[1]; problems.push({ file: `${k}.liquid`, line: ln ? Number(ln) : undefined, msg: `문법 오류: ${m.split(", line")[0].slice(0, 160)}` }); }
  }
  if (problems.length) return { ok: false, problems: problems.slice(0, 40) };

  // 풀어 두기
  const put = (k: string, body: Uint8Array | string, type: string) => s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: `skins/${id}/${ver}/${k}`, Body: body, ContentType: type }));
  await put("templates.json", JSON.stringify(Object.fromEntries(Object.entries(text).filter(([k]) => k !== "__css"))), "application/json");
  if (text.__css !== undefined) await put("style.css", text.__css, "text/css; charset=utf-8");
  for (const [p, d, t] of assets) await put(p, d, t);
  const prev = await getMeta(id);
  const meta: TSkinMeta = {
    id, name, version, ver, author: manifest.author ? String(manifest.author).slice(0, 60) : undefined, core: manifest.core ? String(manifest.core).slice(0, 20) : undefined,
    description: manifest.description ? String(manifest.description).slice(0, 200) : undefined, settings,
    templates: Object.keys(text).filter((k) => k !== "__css" && !k.startsWith("snippets/")), snippets: Object.keys(text).filter((k) => k.startsWith("snippets/")),
    hasCss: text.__css !== undefined, preview: assets.find(([p]) => p.startsWith("preview."))?.[0],
    history: [{ ver, version, at: new Date().toISOString() }, ...(prev?.history ?? [])].slice(0, 4), uploadedAt: new Date().toISOString(), size: total,
  };
  // 오래된 판(남기는 4개 밖) 지우기
  // 정리는 실패해도 설치는 끝낸다(남은 파일은 다음에 다시 지운다)
  for (const old of (prev?.history ?? []).slice(3)) await removePrefix(`skins/${id}/${old.ver}/`).catch((e) => console.error("tskin cleanup", id, old.ver, (e as Error).message));
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `TSKIN#${id}`, SK: "META", GSI1PK: "TSKINS", GSI1SK: id, ...meta, by: byAdmin } }));
  await s3.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: [{ Key: zipKey }] } })).catch(() => {});
  cache.clear(); await bumpContent();
  return { ok: true, meta };
}

async function removePrefix(prefix: string) {
  let token: string | undefined;
  do {
    const r = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix, ContinuationToken: token }));
    const keys = (r.Contents ?? []).map((o) => ({ Key: o.Key! }));
    if (keys.length) await s3.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: keys } }));
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
}

/* ── 읽기 ── */
export async function getMeta(id: string): Promise<TSkinMeta | null> {
  if (!TABLE || !ID_RE.test(id)) return null;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `TSKIN#${id}`, SK: "META" } }));
  return (r.Item as TSkinMeta | undefined) ?? null;
}
export async function listSkins(): Promise<TSkinMeta[]> {
  if (!TABLE) return [];
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "TSKINS" } }));
  return (r.Items ?? []) as TSkinMeta[];
}
export async function getValues(id: string): Promise<Record<string, string | boolean>> {
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `TSKIN#${id}`, SK: "VALUES" } }));
  return (r.Item?.values as Record<string, string | boolean>) ?? {};
}
export async function setValues(id: string, values: Record<string, string | boolean>) {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `TSKIN#${id}`, SK: "VALUES", values } }));
  cache.clear(); await bumpContent();
}
export async function rollback(id: string, ver: string): Promise<boolean> {
  const m = await getMeta(id);
  const h = m?.history.find((x) => x.ver === ver);
  if (!m || !h) return false;
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `TSKIN#${id}`, SK: "META", GSI1PK: "TSKINS", GSI1SK: id, ...m, ver: h.ver, version: h.version, history: [h, ...m.history.filter((x) => x.ver !== ver)] } }));
  cache.clear(); await bumpContent();
  return true;
}
export async function removeSkin(id: string) {
  await removePrefix(`skins/${id}/`);
  const { DeleteCommand } = await import("@aws-sdk/lib-dynamodb");
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `TSKIN#${id}`, SK: "META" } }));
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `TSKIN#${id}`, SK: "VALUES" } }));
  cache.clear(); await bumpContent();
}

/** 그리기에 쓸 스킨(인스턴스 안에서 판마다 한 번 읽는다) */
export type LoadedSkin = { meta: TSkinMeta; templates: Record<string, string>; values: Record<string, string | boolean>; engine: Liquid; css: string | null };
const cache = new Map<string, Promise<Omit<LoadedSkin, "values" | "meta"> | null>>();
// 메타와 설정 값은 콘텐츠 버전(올리기·설정 저장 때 바뀜)마다 한 번 읽고, 템플릿은 판(ver)마다 한 번 읽는다
export async function loadSkin(id: string): Promise<LoadedSkin | null> {
  const [row] = await memo(`tskin:${id}`, async () => { const meta = await getMeta(id); return [{ meta, values: meta ? await getValues(id) : {} }]; });
  const meta = row?.meta;
  if (!meta) return null;
  const key = `${id}@${meta.ver}`;
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      const obj = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: `skins/${id}/${meta.ver}/templates.json` }));
      const templates = JSON.parse(await obj.Body!.transformToString()) as Record<string, string>;
      const engine = makeEngine(Object.fromEntries(Object.entries(templates).map(([k, v]) => [`${k}.liquid`, v])));
      return { templates, engine, css: meta.hasCss ? `/skin-assets/${id}/${meta.ver}/style.css` : null };
    })().catch((e) => { cache.delete(key); console.error("tskin load", e); return null; }));
  }
  const t = await cache.get(key)!;
  return t ? { ...t, meta, values: row.values } : null;
}

/** 설정 값: 저장한 값 → skin.json 기본값 */
export function settingsOf(s: LoadedSkin): Record<string, string | boolean> {
  return Object.fromEntries(s.meta.settings.map((d) => [d.key, s.values[d.key] ?? d.default ?? (d.type === "toggle" ? false : "")]));
}

/** 템플릿 하나를 그려 HTML 문자열로. 실패하면 null(기본 화면으로 대신 그린다) */
export async function renderTemplate(s: LoadedSkin, name: TemplateName, data: Record<string, unknown>): Promise<string | null> {
  if (!(name in s.templates)) return null;
  try { return await s.engine.parseAndRender(s.templates[name], { ...data, settings: settingsOf(s) }); }
  catch (e) { console.error("tskin render", s.meta.id, name, (e as Error).message); return null; }
}

/** 업로드용 서명 주소(zip, 20MB까지) */
export async function presignZip(): Promise<{ key: string; url: string; fields: Record<string, string> }> {
  const { createPresignedPost } = await import("@aws-sdk/s3-presigned-post");
  const { randomBytes } = await import("node:crypto");
  const key = `skins/incoming/${randomBytes(8).toString("hex")}.zip`;
  const p = await createPresignedPost(s3, { Bucket: BUCKET, Key: key, Expires: 600, Conditions: [["content-length-range", 1, 20 * 1024 * 1024]] });
  return { key, url: p.url, fields: p.fields };
}

/** 스킨 파일 내주기(그림·글꼴·style.css). 없는 파일은 null */
export async function readAsset(id: string, ver: string, path: string): Promise<{ body: Uint8Array; type: string } | null> {
  if (!ID_RE.test(id) || !/^[a-z0-9]+$/.test(ver) || path.includes("..")) return null;
  const type = path === "style.css" ? "text/css; charset=utf-8" : assetType(path);
  if (!type || !(path === "style.css" || path.startsWith("assets/") || /^preview\./.test(path))) return null;
  try {
    const o = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: `skins/${id}/${ver}/${path}` }));
    return { body: await o.Body!.transformToByteArray(), type };
  } catch { return null; }
}
