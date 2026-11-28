import "server-only";
import { randomBytes } from "node:crypto";
import { BatchGetCommand, BatchWriteCommand, DeleteCommand, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import type { Grade, User } from "./auth/users";
import { otpState } from "./auth/users";
import type { Photo } from "./types";
import type { Level } from "./access";
import { bumpContent, memo } from "./content-cache";
import { getT } from "@/i18n/server";

/* 게시판
   BOARD#<id> / META      : 게시판 설정 + count(글 수) + last(마지막 번호)
   BOARD#<id> / POST#<6자리 번호> : 글. 번호는 게시판마다 1부터, 지운 번호는 다시 쓰지 않는다(last를 원자적으로 +1)
   BPOST#<id>#<번호> / CMT#… : 댓글(블로그 글 댓글과 같은 모양)
   BPOST#<id>#<번호> / LIKE#<sub> : 추천(한 사람 한 번)
   NOTICES / <scope>#<시각> : 공지. scope = all(전체) 또는 게시판 id. GSI1PK NOTICE#<scope>
*/
export const PER_PAGE = 20;
export const MAX_NOTICES = 5;
export const GRADE_RANK: Record<Grade, number> = { admin: 0, staff: 1, member: 2, new: 3 };

export type Board = { id: string; name: string; desc: string; write: Grade; secret: boolean; files: boolean; menu: boolean; order: number; count?: number; last?: number;
  // 권한(관리 > 권한). 없으면 기본값(access.ts). ai는 예전 값(글·댓글 AI 켜짐과 누가)
  read?: Level; comment?: Level; aiPost?: Level; aiComment?: Level; bots?: Level;
  group?: string; // 게시판 영역 id(settings.boardGroups). 없으면 기본 묶음
  view?: "list" | "gallery"; // 목록 보기. 갤러리는 글의 첫 사진 바둑판
  needPhoto?: boolean; // 사진이 한 장 이상 있어야 글을 올릴 수 있다(갤러리 게시판용)
  qna?: boolean; // 질문 게시판: 글쓴이가 답(댓글) 하나를 채택하면 "해결됨"
  ai?: { post?: boolean; comment?: boolean; who?: string };
};
export type BPost = {
  board: string; no: number; title: string; body: string; html: string; sub: string; at: string; updatedAt?: string;
  views: number; likes: number; cmts?: number; secret?: boolean; photos?: Record<string, Photo>; files?: { name: string; size: string; type: string; key: string }[];
  publishAt?: string; expireAt?: string;
  poll?: { options: string[]; multi: boolean; endsAt?: string }; pollVotes?: Record<string, number>; pollVoters?: number; // 투표(polls.ts)
  ai?: "help" | "write"; // AI 글쓰기를 쓴 글: AI 도움(일부) / AI 작성(절반 이상). 목록과 글 머리에 표시
  thumb?: { key: string; w: number; h: number } | null; // 첫 사진(갤러리 목록용). 저장할 때 본문 순서로 고른다
  solved?: string | null; // 질문 게시판: 채택한 댓글의 SK
};
/** 본문에 처음 나오는 사진(없으면 첫 사진). 갤러리 목록의 대표 사진 */
export function firstPhoto(body: string, photos?: Record<string, Photo>): { key: string; w: number; h: number } | undefined {
  if (!photos) return undefined;
  const id = body.match(/!\[\]\(photo:(\w+)\)/)?.[1];
  const p = (id && photos[id]) || Object.values(photos)[0];
  return p ? { key: p.key, w: p.w, h: p.h } : undefined;
}
export type Notice = { pk: string; sk: string; scope: string; title: string; body: string; html: string; at: string; sub: string };

const pad6 = (n: number) => String(n).padStart(6, "0");
// 목록에 필요한 필드만 읽는다. views·files 등 DynamoDB 예약어가 섞여 있어 모두 별칭으로 쓴다.
const LIST_KEYS = ["board", "no", "title", "sub", "at", "views", "likes", "cmts", "secret", "files", "publishAt", "expireAt", "ai", "poll", "thumb", "solved"];
const LIST_FIELDS = LIST_KEYS.map((_, i) => `#f${i}`).join(", ");
const LIST_NAMES = Object.fromEntries(LIST_KEYS.map((k, i) => [`#f${i}`, k]));

export async function getBoards(): Promise<Board[]> {
  if (!TABLE) return [];
  return memo("boards", async () => {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "BOARDS" } }));
    return ((r.Items ?? []) as unknown as Board[]).sort((a, b) => a.order - b.order);
  });
}
export async function getBoard(id: string): Promise<Board | null> {
  if (!TABLE) return null;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `BOARD#${id}`, SK: "META" } }));
  return (r.Item as unknown as Board) ?? null;
}
export async function createBoard(b: Omit<Board, "count" | "last">): Promise<boolean> {
  try {
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `BOARD#${b.id}`, SK: "META", GSI1PK: "BOARDS", GSI1SK: String(b.order).padStart(4, "0"), ...b, count: 0, last: 0 }, ConditionExpression: "attribute_not_exists(PK)" }));
    await bumpContent();
    return true;
  } catch (e) { if ((e as { name?: string }).name === "ConditionalCheckFailedException") return false; throw e; }
}
export async function setBoardFields(id: string, f: Partial<Pick<Board, "name" | "desc" | "write" | "secret" | "files" | "menu" | "read" | "comment" | "aiPost" | "aiComment" | "bots" | "group" | "view" | "needPhoto" | "qna">>) {
  const ks = Object.keys(f);
  if (!ks.length) return;
  await ddb().send(new UpdateCommand({
    TableName: TABLE, Key: { PK: `BOARD#${id}`, SK: "META" }, ConditionExpression: "attribute_exists(PK)",
    UpdateExpression: `SET ${ks.map((k, i) => `#k${i} = :v${i}`).join(", ")}`,
    ExpressionAttributeNames: Object.fromEntries(ks.map((k, i) => [`#k${i}`, k])),
    ExpressionAttributeValues: Object.fromEntries(ks.map((k, i) => [`:v${i}`, (f as Record<string, unknown>)[k]])),
  }));
  await bumpContent();
}

/** 한 페이지(20개). 번호 역순. 작은 게시판이라 앞에서부터 읽어 자른다(글이 수만 개가 되면 페이지 경계 캐시를 둔다). */
export async function listBoardPosts(id: string, page: number): Promise<BPost[]> {
  const need = page * PER_PAGE;
  const out: BPost[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const r = await ddb().send(new QueryCommand({
      TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": `BOARD#${id}`, ":s": "POST#" },
      ScanIndexForward: false, Limit: Math.min(need - out.length, 500), ExclusiveStartKey: start,
      ProjectionExpression: LIST_FIELDS, ExpressionAttributeNames: LIST_NAMES,
    }));
    out.push(...((r.Items ?? []) as unknown as BPost[]));
    start = r.LastEvaluatedKey;
  } while (start && out.length < need);
  return out.slice((page - 1) * PER_PAGE, page * PER_PAGE);
}
/** 검색(제목·글쓴이): 최근 1000개 안에서 찾는다 */
export async function searchBoardPosts(id: string, q: string, field: "title" | "who", nickOf: (sub: string) => string | undefined): Promise<BPost[]> {
  const r = await ddb().send(new QueryCommand({
    TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": `BOARD#${id}`, ":s": "POST#" }, ScanIndexForward: false, Limit: 1000,
    ProjectionExpression: LIST_FIELDS, ExpressionAttributeNames: LIST_NAMES,
  }));
  const ql = q.toLowerCase();
  return ((r.Items ?? []) as unknown as BPost[]).filter((p) => field === "who" ? (nickOf(p.sub) ?? "").toLowerCase().includes(ql) : p.title.toLowerCase().includes(ql));
}

export async function getBoardPost(id: string, no: number): Promise<BPost | null> {
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `BOARD#${id}`, SK: `POST#${pad6(no)}` } }));
  return (r.Item as unknown as BPost) ?? null;
}

/** 새 글: 번호를 하나 올리고(지운 번호는 다시 쓰지 않음) 글을 넣는다. 둘 다 되거나 둘 다 안 된다. */
/** 이 글이 목록 몇 쪽에 있는지(번호가 더 큰 글 수로 센다) */
export async function pageOf(id: string, no: number): Promise<number> {
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p AND SK > :s", ExpressionAttributeValues: { ":p": `BOARD#${id}`, ":s": `POST#${pad6(no)}` }, Select: "COUNT" }));
  return Math.floor((r.Count ?? 0) / PER_PAGE) + 1;
}
export async function createBoardPost(id: string, p: Omit<BPost, "board" | "no" | "views" | "likes" | "at">): Promise<number> {
  const meta = await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `BOARD#${id}`, SK: "META" }, UpdateExpression: "ADD #l :one", ExpressionAttributeNames: { "#l": "last" }, ExpressionAttributeValues: { ":one": 1 }, ConditionExpression: "attribute_exists(PK)", ReturnValues: "UPDATED_NEW" }));
  const no = Number(meta.Attributes?.last);
  await ddb().send(new TransactWriteCommand({
    TransactItems: [
      { Put: { TableName: TABLE, Item: { PK: `BOARD#${id}`, SK: `POST#${pad6(no)}`, board: id, no, views: 0, likes: 0, cmts: 0, at: new Date().toISOString(), ...p }, ConditionExpression: "attribute_not_exists(PK)" } },
      { Update: { TableName: TABLE, Key: { PK: `BOARD#${id}`, SK: "META" }, UpdateExpression: "ADD #c :one", ExpressionAttributeNames: { "#c": "count" }, ExpressionAttributeValues: { ":one": 1 } } },
    ],
  }));
  await bumpContent();
  return no;
}
export async function updateBoardPost(id: string, no: number, f: Partial<Pick<BPost, "title" | "body" | "html" | "secret" | "photos" | "files" | "ai" | "thumb" | "solved">>) {
  const ks = Object.keys(f);
  await ddb().send(new UpdateCommand({
    TableName: TABLE, Key: { PK: `BOARD#${id}`, SK: `POST#${pad6(no)}` }, ConditionExpression: "attribute_exists(PK)",
    UpdateExpression: `SET ${[...ks.map((k, i) => `#k${i} = :v${i}`), "updatedAt = :u"].join(", ")}`,
    ExpressionAttributeNames: Object.fromEntries(ks.map((k, i) => [`#k${i}`, k])),
    ExpressionAttributeValues: { ...Object.fromEntries(ks.map((k, i) => [`:v${i}`, (f as Record<string, unknown>)[k]])), ":u": new Date().toISOString() },
  }));
}
export async function deleteBoardPost(id: string, no: number) {
  await ddb().send(new TransactWriteCommand({
    TransactItems: [
      { Delete: { TableName: TABLE, Key: { PK: `BOARD#${id}`, SK: `POST#${pad6(no)}` }, ConditionExpression: "attribute_exists(PK)" } },
      { Update: { TableName: TABLE, Key: { PK: `BOARD#${id}`, SK: "META" }, UpdateExpression: "ADD #c :m", ExpressionAttributeNames: { "#c": "count" }, ExpressionAttributeValues: { ":m": -1 } } },
    ],
  }));
  await bumpContent();
}
export async function addView(id: string, no: number) {
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `BOARD#${id}`, SK: `POST#${pad6(no)}` }, UpdateExpression: "ADD #v :one", ExpressionAttributeNames: { "#v": "views" }, ExpressionAttributeValues: { ":one": 1 }, ConditionExpression: "attribute_exists(PK)" })).catch(() => {});
}
export async function bumpCmts(id: string, no: number, d: number) {
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `BOARD#${id}`, SK: `POST#${pad6(no)}` }, UpdateExpression: "ADD cmts :d", ExpressionAttributeValues: { ":d": d }, ConditionExpression: "attribute_exists(PK)" })).catch(() => {});
}
export async function hasLiked(id: string, no: number, sub: string): Promise<boolean> {
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `BPOST#${id}#${no}`, SK: `LIKE#${sub}` } }));
  return !!r.Item;
}
/** 추천 켜기·끄기 */
export async function toggleLike(id: string, no: number, sub: string): Promise<boolean> {
  const liked = await hasLiked(id, no, sub);
  const postKey = { PK: `BOARD#${id}`, SK: `POST#${pad6(no)}` };
  await ddb().send(new TransactWriteCommand({
    TransactItems: liked
      ? [{ Delete: { TableName: TABLE, Key: { PK: `BPOST#${id}#${no}`, SK: `LIKE#${sub}` } } }, { Update: { TableName: TABLE, Key: postKey, UpdateExpression: "ADD likes :m", ExpressionAttributeValues: { ":m": -1 } } }]
      : [{ Put: { TableName: TABLE, Item: { PK: `BPOST#${id}#${no}`, SK: `LIKE#${sub}`, at: new Date().toISOString() }, ConditionExpression: "attribute_not_exists(PK)" } }, { Update: { TableName: TABLE, Key: postKey, UpdateExpression: "ADD likes :one", ExpressionAttributeValues: { ":one": 1 }, ConditionExpression: "attribute_exists(PK)" } }],
  }));
  return !liked;
}

// ── 시간 설정 글과 가림 ──
export type BStatus = "normal" | "scheduled" | "expiring" | "gone";
export function bstatus(p: Pick<BPost, "publishAt" | "expireAt">, now = Date.now()): BStatus {
  if (p.publishAt && Date.parse(p.publishAt) > now) return "scheduled";
  if (p.expireAt && Date.parse(p.expireAt) <= now) return "gone";
  return p.expireAt ? "expiring" : "normal";
}
export function canWrite(u: User | null, b: Board): { ok: boolean; why?: string } {
  if (!u) return { ok: false, why: "login" };
  if (u.block === "forever" || (u.blockUntil && Date.parse(u.blockUntil) > Date.now())) return { ok: false, why: "blocked" };
  if (GRADE_RANK[u.grade] > GRADE_RANK[b.write]) return { ok: false, why: "grade" };
  if (otpState(u) === "overdue") return { ok: false, why: "otp" };
  return { ok: true };
}

// ── 글쓴이 ──
export type Author = { nick: string; grade: Grade | null; blinded: boolean };
export async function authors(subs: string[]): Promise<Map<string, Author>> {
  const t = await getT("public");
  const m = new Map<string, Author>();
  const uniq = [...new Set(subs.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 100) {
    const r = await ddb().send(new BatchGetCommand({ RequestItems: { [TABLE]: { Keys: uniq.slice(i, i + 100).map((s) => ({ PK: `USER#${s}`, SK: "META" })) } } }));
    for (const u of (r.Responses?.[TABLE] ?? []) as unknown as User[]) {
      m.set(u.sub, u.withdrawnAt ? { nick: t("comments.formerMember"), grade: null, blinded: false } : { nick: u.nick ?? "?", grade: u.grade, blinded: otpState(u) === "overdue" });
    }
  }
  return m;
}

// ── 공지 ──
export async function noticesFor(boardId: string | null): Promise<Notice[]> {
  if (!TABLE) return [];
  const q = (scope: string) => ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": `NOTICE#${scope}` }, ScanIndexForward: false }));
  const [all, own] = await Promise.all([q("all"), boardId ? q(boardId) : Promise.resolve({ Items: [] })]);
  const map = (i: Record<string, unknown>) => ({ pk: i.PK, sk: i.SK, scope: i.scope, title: i.title, body: i.body, html: i.html, at: i.at, sub: i.sub }) as Notice;
  return [...(all.Items ?? []).map(map), ...(own.Items ?? []).map(map)].slice(0, MAX_NOTICES);
}
/** 최신 글(첫 화면)의 공지: home = 맨 위 고정(가장 최근 하나), feed = 글처럼 목록에 섞이는 공지 */
export async function homeNotices(): Promise<{ pinned: Notice | null; feed: Notice[] }> {
  if (!TABLE) return { pinned: null, feed: [] };
  const q = (scope: string, limit: number) => ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": `NOTICE#${scope}` }, ScanIndexForward: false, Limit: limit }));
  const map = (i: Record<string, unknown>) => ({ pk: i.PK, sk: i.SK, scope: i.scope, title: i.title, body: i.body, html: i.html, at: i.at, sub: i.sub }) as Notice;
  const [h, f] = await Promise.all([q("home", 1), q("feed", 30)]);
  return { pinned: h.Items?.[0] ? map(h.Items[0]) : null, feed: (f.Items ?? []).map(map) };
}
export async function allNotices(): Promise<Notice[]> {
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p", ExpressionAttributeValues: { ":p": "NOTICES" }, ScanIndexForward: false }));
  return (r.Items ?? []).map((i) => ({ pk: i.PK, sk: i.SK, scope: i.scope, title: i.title, body: i.body, html: i.html, at: i.at, sub: i.sub }) as Notice);
}
export async function getNotice(sk: string): Promise<Notice | null> {
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "NOTICES", SK: sk } }));
  const i = r.Item;
  return i ? ({ pk: i.PK, sk: i.SK, scope: i.scope, title: i.title, body: i.body, html: i.html, at: i.at, sub: i.sub } as Notice) : null;
}
export async function createNotice(n: Omit<Notice, "pk" | "sk" | "at">): Promise<string> {
  const at = new Date().toISOString();
  const sk = `${n.scope}#${at}#${randomBytes(3).toString("hex")}`;
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "NOTICES", SK: sk, GSI1PK: `NOTICE#${n.scope}`, GSI1SK: at, ...n, at } }));
  return sk;
}
/** 게시판 통째로 지우기: 게시판·글·댓글·추천·그 게시판 공지. 올린 사진·파일은 S3에 남는다(버전 관리로 복구 가능). */
export async function deleteBoard(id: string): Promise<number> {
  const keys: { PK: string; SK: string }[] = [];
  const collect = async (pk: string) => {
    let start: Record<string, unknown> | undefined;
    do {
      const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p", ExpressionAttributeValues: { ":p": pk }, ProjectionExpression: "PK, SK", ExclusiveStartKey: start }));
      keys.push(...((r.Items ?? []) as { PK: string; SK: string }[]));
      start = r.LastEvaluatedKey;
    } while (start);
  };
  const meta = await getBoard(id);
  if (!meta) return 0;
  await collect(`BOARD#${id}`);
  for (let no = 1; no <= Number(meta.last ?? 0); no++) await collect(`BPOST#${id}#${no}`);
  const notices = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": `NOTICE#${id}` } }));
  keys.push(...(notices.Items ?? []).map((n) => ({ PK: String(n.PK), SK: String(n.SK) })));
  for (let i = 0; i < keys.length; i += 25) {
    let req: Record<string, unknown[]> | undefined = { [TABLE]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })) };
    for (let tries = 0; req && Object.keys(req).length && tries < 5; tries++) {
      const r = await ddb().send(new BatchWriteCommand({ RequestItems: req as never }));
      req = r.UnprocessedItems as Record<string, unknown[]> | undefined;
      if (req && Object.keys(req).length) await new Promise((ok) => setTimeout(ok, 200 * (tries + 1)));
    }
  }
  await bumpContent();
  return Number(meta.count ?? 0);
}

export async function updateNotice(sk: string, f: { title: string; body: string; html: string }) {
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: "NOTICES", SK: sk }, UpdateExpression: "SET #t = :t, #b = :b, #h = :h, editedAt = :e", ExpressionAttributeNames: { "#t": "title", "#b": "body", "#h": "html" }, ExpressionAttributeValues: { ":t": f.title, ":b": f.body, ":h": f.html, ":e": new Date().toISOString() }, ConditionExpression: "attribute_exists(PK)" }));
}
export async function deleteNotice(sk: string) {
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: "NOTICES", SK: sk } }));
}
