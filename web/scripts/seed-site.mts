/* 사이트에 예시 콘텐츠 채우기(데모·소개 페이지용). sites/<사이트>/seed/의 content.mjs와 images.mjs를 읽어 DB와 사진 저장소에 넣는다.
   실행(web 폴더에서): AWS_PROFILE=<프로필> TABLE_NAME=<테이블> MEDIA_BUCKET=<미디어 버킷> npx tsx scripts/seed-site.mts <사이트>
   - 다시 돌려도 같은 키에 덮어쓴다(글 주소, 게시판 번호, 댓글 순번이 고정). 사진은 한 번 올린 것을 SITE/SEED에 기억해 다시 올리지 않는다.
   - 회원은 로그인할 수 없는 예시 회원(sub가 seed-로 시작)이다. 사이트 관리자(첫 관리자)의 닉네임을 content의 OWNER_NICK으로 바꾼다. */
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { BatchWriteCommand, DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { renderMarkdown } from "../src/lib/markdown.ts";

const site = process.argv[2];
const TABLE = process.env.TABLE_NAME, BUCKET = process.env.MEDIA_BUCKET;
if (!site || !TABLE || !BUCKET) { console.error("사용법: TABLE_NAME=… MEDIA_BUCKET=… npx tsx scripts/seed-site.mts <사이트>"); process.exit(1); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const C = await import(path.join(root, "sites", site, "seed", "content.mjs"));
const { IMAGES } = await import(path.join(root, "sites", site, "seed", "images.mjs"));
const region = "ap-northeast-2";
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), { marshallOptions: { removeUndefinedValues: true } });
const s3 = new S3Client({ region });
const put = (Item: Record<string, unknown>) => ddb.send(new PutCommand({ TableName: TABLE, Item }));
const get = async (PK: string, SK: string) => (await ddb.send(new GetCommand({ TableName: TABLE, Key: { PK, SK } }))).Item;
const iso = (s: string) => new Date(s).toISOString();
const pad4 = (n: number) => String(n).padStart(4, "0"), pad6 = (n: number) => String(n).padStart(6, "0");
const h4 = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 8);

/* 1. 관리자와 예시 회원 */
const admins = await ddb.send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "USERS" } }));
const owner = (admins.Items ?? []).filter((u) => u.grade === "admin" && !String(u.sub).startsWith("seed-")).sort((a, b) => String(a.joined).localeCompare(String(b.joined)))[0];
if (!owner) throw new Error("관리자가 없어요. 먼저 사이트에 로그인해 설치 마법사를 마쳐 주세요.");
const ownerSub = String(owner.sub);
if (owner.nick !== C.OWNER_NICK) {
  if (owner.nick) await ddb.send(new DeleteCommand({ TableName: TABLE, Key: { PK: `NICK#${String(owner.nick).toLowerCase()}`, SK: "META" } }));
  await ddb.send(new UpdateCommand({ TableName: TABLE, Key: { PK: `USER#${ownerSub}`, SK: "META" }, UpdateExpression: "SET nick = :n", ExpressionAttributeValues: { ":n": C.OWNER_NICK } }));
  const lower = C.OWNER_NICK.toLowerCase();
  await put({ PK: `NICK#${lower}`, SK: "META", sub: ownerSub, nick: C.OWNER_NICK, GSI1PK: `NICKIDX#${lower[0]}`, GSI1SK: lower });
}
const subOf = (by: string) => (by === "owner" ? ownerSub : `seed-${by}`);
for (const u of C.USERS) {
  const sub = `seed-${u.id}`, joined = iso(`${u.joined}T12:00:00+09:00`), lower = u.nick.toLowerCase();
  await put({ PK: `USER#${sub}`, SK: "META", GSI1PK: "USERS", GSI1SK: joined, sub, email: `${u.id}@example.invalid`, nick: u.nick, grade: u.grade, joined, otp: false, otpDue: "2099-12-31" });
  await put({ PK: `NICK#${lower}`, SK: "META", sub, nick: u.nick, GSI1PK: `NICKIDX#${lower[0]}`, GSI1SK: lower });
}
console.log("회원", C.USERS.length + 1);

/* 2. 카테고리, 게시판, 메뉴, 설정 */
for (const c of C.CATEGORIES) await put({ PK: `CAT#${c.id}`, SK: "META", GSI1PK: "CATS", GSI1SK: `${pad4(c.order)}#${c.id}`, ...c });
for (const b of C.BOARDS) {
  const posts = C.BOARD_POSTS.filter((p: { board: string }) => p.board === b.id).length;
  await put({ PK: `BOARD#${b.id}`, SK: "META", GSI1PK: "BOARDS", GSI1SK: pad4(b.order), ...b, secret: false, menu: true, count: posts, last: posts });
}
const tops = C.CATEGORIES.filter((c: { parent?: string }) => !c.parent);
await put({ PK: "SITE", SK: "MENU", items: [{ key: "latest", show: true }, ...tops.map((c: { id: string }) => ({ key: `cat-${c.id}`, show: true, kids: "always" })), { key: "boards", show: true, kids: "active" }, { key: "archive", show: true }] });
const settings = (await get("SITE", "SETTINGS")) ?? { PK: "SITE", SK: "SETTINGS" };
await put({ ...settings, boardsLabel: "커뮤니티" });

/* 3. 사진: SVG → JPEG → originals/에 올리고 사진 Lambda가 바꿀 때까지 기다린다 */
const seedState = (await get("SITE", "SEED")) ?? { PK: "SITE", SK: "SEED", media: {} };
const media: Record<string, { key: string; w: number; h: number }> = seedState.media ?? {};
const need = new Set<string>();
for (const p of C.POSTS) { if (p.cover) need.add(p.cover); for (const ph of Object.values(p.photos ?? {}) as { img: string }[]) need.add(ph.img); }
for (const name of need) {
  if (media[name]) continue;
  const { svg } = IMAGES[name]();
  const buf = await sharp(Buffer.from(svg)).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  const id = createHash("sha1").update(`${site}:${name}:${Date.now()}`).digest("hex").slice(0, 16), key = `originals/${id}/${name}.jpg`;
  await put({ PK: `MEDIA#${id}`, SK: "META", status: "uploading", name: `${name}.jpg`, original: key, createdAt: new Date().toISOString(), by: ownerSub });
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: buf, ContentType: "image/jpeg" }));
  let it: Record<string, unknown> | undefined;
  for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 1500)); it = await get(`MEDIA#${id}`, "META"); if (it?.status === "ready" || it?.status === "failed") break; }
  if (it?.status !== "ready") throw new Error(`사진 변환 실패: ${name}`);
  media[name] = { key: `media/${id}`, w: Number(it.w), h: Number(it.h) };
  console.log("사진", name, media[name].w, "×", media[name].h);
  await put({ ...seedState, media });
}

/* 4. 블로그 글과 댓글 */
const excerpt = (md: string) => {
  const para = md.split(/\n\s*\n/).map((s) => s.trim()).find((s) => s && !s.startsWith("!") && !s.startsWith("#") && !s.startsWith("```") && !s.startsWith("-") && !s.startsWith("|") && !s.startsWith(">"));
  const plain = (para ?? "").replace(/[*_`>#[\]()]/g, "").replace(/\s+/g, " ").trim();
  return plain.length > 80 ? plain.slice(0, 79) + "…" : plain;
};
const batch = async (items: Record<string, unknown>[]) => { for (let i = 0; i < items.length; i += 25) await ddb.send(new BatchWriteCommand({ RequestItems: { [TABLE]: items.slice(i, i + 25).map((Item) => ({ PutRequest: { Item } })) } })); };
type Cm = { by: string; at: string; text: string; reply?: number; ai?: string };
const commentItems = (pk: string, list: Cm[]) => {
  const sks = list.map((c, i) => `CMT#${iso(c.at)}#${h4(pk + i)}`);
  return list.map((c, i) => {
    let top = c.reply;
    while (top !== undefined && list[top]?.reply !== undefined) top = list[top].reply; // 답글은 맨 위 댓글 아래로
    return { PK: pk, SK: sks[i], sub: subOf(c.by), text: c.text, at: iso(c.at), ...(top !== undefined ? { parent: sks[top] } : {}), ...(c.ai ? { ai: c.ai } : {}) };
  });
};
for (const p of C.POSTS) {
  const photos: Record<string, Record<string, unknown>> = {};
  for (const [n, ph] of Object.entries(p.photos ?? {}) as [string, { img: string; cap?: string; exif?: string }][]) photos[n] = { ...media[ph.img], cap: ph.cap ?? "", exif: ph.exif ?? "", showExif: !!ph.exif };
  const at = iso(p.at);
  await put({
    PK: `POST#${p.slug}`, SK: "META", GSI1PK: `CATPOSTS#${p.cat}`, GSI1SK: `${at}#${p.slug}`,
    slug: p.slug, title: p.title, category: p.cat, excerpt: excerpt(p.body), body: p.body, html: await renderMarkdown(p.body, photos as never), photos,
    ...(p.cover ? { cover: media[p.cover] } : {}), status: "published", publishedAt: at, createdAt: at, updatedAt: at, author: ownerSub, broadcastAt: at,
  });
  const cms = C.POST_COMMENTS[p.slug];
  if (cms) await batch(commentItems(`POST#${p.slug}`, cms));
}
console.log("블로그 글", C.POSTS.length);

/* 5. 게시판 글과 댓글 */
for (const b of C.BOARDS) {
  const list = C.BOARD_POSTS.filter((p: { board: string }) => p.board === b.id).sort((x: { at: string }, y: { at: string }) => x.at.localeCompare(y.at));
  let no = 0;
  for (const p of list) {
    no++;
    const cms = (p.comments ?? []) as Cm[];
    await put({ PK: `BOARD#${b.id}`, SK: `POST#${pad6(no)}`, board: b.id, no, title: p.title, body: p.body, html: await renderMarkdown(p.body), sub: subOf(p.by), at: iso(p.at), views: p.views, likes: p.likes, cmts: cms.length, photos: {}, files: [], ...(p.ai ? { ai: p.ai } : {}) });
    if (cms.length) await batch(commentItems(`BPOST#${b.id}#${no}`, cms));
  }
}
console.log("게시판 글", C.BOARD_POSTS.length);

/* 6. 공지 */
for (const n of C.NOTICES) {
  const at = iso(n.at);
  await put({ PK: "NOTICES", SK: `${n.scope}#${at}#${h4(n.title)}`, GSI1PK: `NOTICE#${n.scope}`, GSI1SK: at, scope: n.scope, title: n.title, body: n.body, html: await renderMarkdown(n.body), at, sub: ownerSub });
}
console.log("공지", C.NOTICES.length);

/* 7. 방문 통계(최근 30일, 관리 > 통계 화면용 예시 숫자) */
const kstDay = (t: number) => new Date(t + 9 * 3600000).toISOString().slice(0, 10);
const rnd = (seed: number) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
const r = rnd(42);
const ttl = Math.floor(Date.now() / 1000) + 400 * 86400;
const paths = C.POSTS.map((p: { slug: string }) => `/posts/${p.slug}`);
const stat: Record<string, unknown>[] = [];
for (let d = 29; d >= 0; d--) {
  const day = kstDay(Date.now() - d * 86400000), pk = `STAT#${day}`;
  const weekend = [0, 6].includes(new Date(`${day}T12:00:00+09:00`).getDay());
  const total = Math.round((90 + (29 - d) * 3.2) * (weekend ? 1.45 : 1) * (0.85 + r() * 0.3));
  stat.push({ PK: pk, SK: "TOTAL", n: total, ttl });
  let left = total;
  for (const [i, p] of [["/", 0.28], ...paths.map((x: string, k: number) => [x, 0.05 + (k / paths.length) * 0.05])].entries()) {
    const n = Math.max(0, Math.round(total * Number(p[1]) * (0.6 + r() * 0.8)));
    if (!n || left <= 0) continue;
    left -= n;
    stat.push({ PK: pk, SK: `P#${p[0]}`, n, ttl });
    if (i > 0) stat.push({ PK: pk, SK: `RD#${p[0]}`, n: Math.round(n * (0.35 + r() * 0.35)), ttl });
  }
  const src = { search: 0.42, direct: 0.26, sns: 0.18, other: 0.09, youtube: 0.05 };
  for (const [k, v] of Object.entries(src)) stat.push({ PK: pk, SK: `R#${k}`, n: Math.round(total * 0.6 * v * (0.8 + r() * 0.4)), ttl });
  for (const [h, v] of [["google.com", 0.25], ["naver.com", 0.14], ["instagram.com", 0.08], ["threads.net", 0.05]] as const) stat.push({ PK: pk, SK: `H#${h}`, n: Math.round(total * 0.6 * v * (0.8 + r() * 0.4)), ttl });
}
await batch(stat);
console.log("통계", stat.length);

await ddb.send(new UpdateCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "VERSION" }, UpdateExpression: "ADD v :one", ExpressionAttributeValues: { ":one": 1 } }));
console.log("끝");
