import "server-only";
import { randomBytes } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, REGION, TABLE } from "./aws";
import { getT } from "@/i18n/server";

/* 관리 > AI로 작성: 자료(라이브러리)와 작업.
   - 자료: USER#<sub>/EVID#<번호>. 사진은 올린 사진(media/<id>)을 가리키고, 글·코드·메모는 본문을 S3 work/<번호>.txt에 둔다(비공개 버킷).
   - 작업: USER#<sub>/WORK#<번호>. 넣은 자료와 역할, 요청 기록, 스타일, 지금 초안. AI Lambda가 같은 항목을 읽어 초안을 쓴다.
   - 자료 보관(keep): 켜 두면 발행한 뒤에도 자료를 S3에 남겨 다음 작업에 다시 쓴다. 끄면 발행할 때 이 작업에만 쓴 글 자료를 지운다
     (사진은 글에 들어가므로 지우지 않는다). */
const s3 = new S3Client({ region: REGION });
const BUCKET = process.env.MEDIA_BUCKET ?? "";

export type EvKind = "photo" | "text" | "code" | "memo" | "post" | "reply" | "work"; // post·reply·work: 내 기록에서 가져온 것(records.ts)
export type Evidence = { id: string; kind: EvKind; name: string; chars?: number; preview?: string; photo?: { key: string; w: number; h: number; exif?: string }; source?: string; createdAt: string };
export type Role = "fact" | "style" | "revise";
export const ROLES: Role[] = ["fact", "style", "revise"]; // 화면 이름은 사전 admin ws.role.*
export type Style = "mine" | "pro" | "friendly" | "brief";
export const STYLES: Style[] = ["mine", "pro", "friendly", "brief"]; // 화면 이름은 사전 admin ws.style.*
export type WorkRef = { id: string; role: Role; num?: string }; // num: 사진 번호(01, 02…). 초안에서 ![](photo:01)로 쓴다
export type Work = {
  id: string; title: string; style: Style; refs: WorkRef[]; turns: { prompt: string; at: string }[];
  draft: string; prevDraft?: string; suggestedTitle?: string; keep: boolean; status: "open" | "published"; slug?: string; createdAt: string; updatedAt: string;
};

export const TEXT_MAX = 200_000; // 자료 하나(글자)
export const EVIDENCE_MAX = 300; // 라이브러리
export const WORK_REFS_MAX = 30, WORK_PHOTOS_MAX = 10;
const nid = () => randomBytes(8).toString("hex");
const user = (sub: string) => `USER#${sub}`;
const strip = <T,>(i: Record<string, unknown>): T => { const { PK: _p, SK: _s, ...r } = i; void _p; void _s; return r as T; };

export async function listEvidence(sub: string): Promise<Evidence[]> {
  const out: Evidence[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": user(sub), ":s": "EVID#" }, ExclusiveStartKey: start }));
    out.push(...(r.Items ?? []).map((i) => strip<Evidence>(i)));
    start = r.LastEvaluatedKey;
  } while (start);
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function addTextEvidence(sub: string, kind: Exclude<EvKind, "photo">, name: string, text: string, source?: string): Promise<Evidence> {
  const id = nid();
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: `work/${id}.txt`, Body: text, ContentType: "text/plain; charset=utf-8" }));
  const ev: Evidence = { id, kind, name: name.slice(0, 120), chars: text.length, preview: text.slice(0, 240), ...(source ? { source } : {}), createdAt: new Date().toISOString() };
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: user(sub), SK: `EVID#${id}`, ...ev } }));
  return ev;
}

export async function addPhotoEvidence(sub: string, name: string, photo: { key: string; w: number; h: number; exif?: string }): Promise<Evidence> {
  const id = nid();
  const ev: Evidence = { id, kind: "photo", name: name.slice(0, 120), photo, createdAt: new Date().toISOString() };
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: user(sub), SK: `EVID#${id}`, ...ev } }));
  return ev;
}

export async function removeEvidence(sub: string, id: string): Promise<void> {
  if (!/^[a-f0-9]{16}$/.test(id)) return;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: user(sub), SK: `EVID#${id}` } }));
  if (!r.Item) return;
  if (r.Item.kind !== "photo") await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: `work/${id}.txt` })).catch(() => {});
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: user(sub), SK: `EVID#${id}` } }));
}

export async function listWorks(sub: string): Promise<Pick<Work, "id" | "title" | "status" | "slug" | "updatedAt">[]> {
  const tt = await getT("public");
  const r = await ddb().send(new QueryCommand({
    TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": user(sub), ":s": "WORK#" },
    ProjectionExpression: "id, title, #st, slug, updatedAt, suggestedTitle", ExpressionAttributeNames: { "#st": "status" },
  }));
  return (r.Items ?? []).map((i) => ({ id: i.id, title: i.title || i.suggestedTitle || tt("work.untitledWork"), status: i.status, slug: i.slug, updatedAt: i.updatedAt }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getWork(sub: string, id: string): Promise<Work | null> {
  if (!/^[a-f0-9]{16}$/.test(id)) return null;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: user(sub), SK: `WORK#${id}` } }));
  return r.Item ? strip<Work>(r.Item) : null;
}

export async function newWork(sub: string, from?: Work): Promise<Work> {
  const at = new Date().toISOString();
  const style = from?.style ?? (await getPrefs(sub)).style;
  const w: Work = { id: nid(), title: "", style, refs: from ? from.refs.map((r) => ({ ...r })) : [], turns: [], draft: "", keep: true, status: "open", createdAt: at, updatedAt: at };
  await putWork(sub, w);
  return w;
}

export async function putWork(sub: string, w: Work): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: user(sub), SK: `WORK#${w.id}`, ...w, updatedAt: new Date().toISOString() } }));
}

export async function deleteWork(sub: string, id: string): Promise<void> {
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: user(sub), SK: `WORK#${id}` } }));
}

/** 이 작업에서만 쓴 자료를 지운다.
    다른 작업(발행한 작업 포함)에 들어 있는 자료는 남긴다. 글·코드·메모는 S3 본문까지 지운다. 사진은 photos가 참일 때만 라이브러리에서 빼고, 사진 파일은 글에 들어갔을 수 있어 남긴다. */
export async function dropEvidenceOf(sub: string, w: Work, opts: { photos: boolean }): Promise<number> {
  const evs = new Map((await listEvidence(sub)).map((e) => [e.id, e]));
  const others = new Set<string>();
  for (const [id, refs] of await workRefs(sub)) if (id !== w.id) refs.forEach((r) => others.add(r));
  let n = 0;
  for (const r of w.refs) {
    const e = evs.get(r.id);
    if (!e || others.has(r.id) || (e.kind === "photo" && !opts.photos)) continue;
    await removeEvidence(sub, r.id); n++;
  }
  return n;
}
/** 자료 보관을 끈 작업을 발행하면: 이 작업에서만 쓴 글 자료를 지운다 */
export async function dropUsedEvidence(sub: string, w: Work): Promise<number> {
  return w.keep ? 0 : dropEvidenceOf(sub, w, { photos: false });
}

/** 작업마다 넣은 자료 번호(라이브러리의 '쓰는 작업 수'와 지울 때 확인에 쓴다) */
export async function workRefs(sub: string): Promise<Map<string, string[]>> {
  const r = await ddb().send(new QueryCommand({
    TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": user(sub), ":s": "WORK#" },
    ProjectionExpression: "id, refs",
  }));
  return new Map((r.Items ?? []).map((i) => [i.id as string, ((i.refs ?? []) as WorkRef[]).map((x) => x.id)]));
}

/* ── 근거 보기: 문단과 비슷한 내용이 든 자료를 찾는다(AI를 부르지 않고 글자 조각 겹침으로 센다) ── */
async function readText(id: string): Promise<string> {
  const o = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: `work/${id}.txt` }));
  return (await o.Body?.transformToString("utf-8")) ?? "";
}
const norm = (t: string) => t.replace(/!\[\]\(photo:\w+\)|[⟦⟧#*_`>\[\]()-]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
const grams = (t: string, n = 3) => { const g = new Set<string>(); const c = t.replace(/\s/g, ""); for (let i = 0; i + n <= c.length; i++) g.add(c.slice(i, i + n)); return g; };

export type Source = { id: string; name: string; kind: EvKind; score: number; snippet?: string };
export async function findSources(sub: string, w: Work, block: string): Promise<Source[]> {
  const out: Source[] = [];
  const evs = new Map((await listEvidence(sub)).map((e) => [e.id, e]));
  const photoNums = [...block.matchAll(/photo:(\w+)/g)].map((m) => m[1]);
  const q = norm(block), qg = grams(q);
  for (const r of w.refs) {
    const e = evs.get(r.id); if (!e) continue;
    if (e.kind === "photo") { if (r.num && photoNums.includes(r.num)) out.push({ id: e.id, name: e.name, kind: e.kind, score: 1 }); continue; }
    if (qg.size < 4) continue;
    const text = await readText(e.id).catch(() => "");
    const tn = norm(text), tg = grams(tn);
    let hit = 0; for (const g of qg) if (tg.has(g)) hit++;
    const score = hit / qg.size;
    if (score < 0.12) continue;
    // 가장 많이 겹치는 부분(문장 하나 정도)을 보여 준다
    const sents = text.split(/(?<=[.!?。]|다\.|요\.)\s+|\n+/).map((x) => x.trim()).filter((x) => x.length > 4);
    let best = "", bs = 0;
    for (const st of sents) { const sg = grams(norm(st)); let h = 0; for (const g of sg) if (qg.has(g)) h++; const sc = h / Math.max(8, sg.size); if (sc > bs) { bs = sc; best = st; } }
    out.push({ id: e.id, name: e.name, kind: e.kind, score: Math.round(score * 100) / 100, snippet: best.slice(0, 200) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}

/* ── 기본값: 새 작업의 말투, 자주 쓰는 요청 ── */
export type WorkPrefs = { style: Style; snippets: string[] };
export async function getPrefs(sub: string): Promise<WorkPrefs> {
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: user(sub), SK: "WORKPREF" } }));
  return { style: (r.Item?.style as Style) ?? "mine", snippets: (r.Item?.snippets as string[]) ?? [] };
}
export async function savePrefs(sub: string, p: Partial<WorkPrefs>): Promise<void> {
  const sets: string[] = [], vals: Record<string, unknown> = {};
  if (p.style) { sets.push("#st = :st"); vals[":st"] = p.style; }
  if (p.snippets) { sets.push("snippets = :sn"); vals[":sn"] = p.snippets; }
  if (!sets.length) return;
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: user(sub), SK: "WORKPREF" }, UpdateExpression: `SET ${sets.join(", ")}`, ExpressionAttributeValues: vals, ...(p.style ? { ExpressionAttributeNames: { "#st": "style" } } : {}) }));
}
