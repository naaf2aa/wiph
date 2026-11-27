import "server-only";
import { BatchWriteCommand, DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { renderMarkdown } from "./markdown";
import type { Category, MenuItem, Page, Post } from "./types";
import { bumpContent } from "./content-cache";

/* 관리 화면의 쓰기 작업. 부르는 쪽(API)에서 requireStaff()와 sameOrigin()을 먼저 확인한다. */
const pad4 = (n: number) => String(n).padStart(4, "0");
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;

export function excerptFrom(body: string): string {
  const para = body.split(/\n\s*\n/).map((s) => s.trim()).find((s) => s && !s.startsWith("!") && !s.startsWith("#") && !s.startsWith("```") && !s.startsWith("-"));
  const plain = (para ?? "").replace(/[*_`>#[\]()]/g, "").replace(/\s+/g, " ").trim();
  return plain.length > 80 ? plain.slice(0, 79) + "…" : plain;
}

/** 관리 화면 목록: 임시저장·예약 글까지 전부. 카테고리마다 GSI1(CATPOSTS#)로 가져온다(Scan 권한을 주지 않으려고). */
export async function allPostsAdmin(): Promise<Post[]> {
  const cats = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "CATS" }, ProjectionExpression: "id" }));
  const lists = await Promise.all((cats.Items ?? []).map(async (c) => {
    const out: Post[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": `CATPOSTS#${c.id}` }, ExclusiveStartKey: start }));
      out.push(...((r.Items ?? []) as unknown as Post[]));
      start = r.LastEvaluatedKey;
    } while (start);
    return out;
  }));
  return lists.flat().sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export async function getPostAny(slug: string): Promise<Post | null> {
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `POST#${slug}`, SK: "META" } }));
  return (r.Item as unknown as Post) ?? null;
}

export type PostInput = Pick<Post, "slug" | "title" | "category" | "excerpt" | "body" | "status" | "publishedAt" | "obsidian" | "photos" | "cover" | "files" | "youtube" | "seoTitle" | "seoDescription" | "noindex" | "series" | "seriesNo">;

/** 글 저장. 새 글이면 주소(slug)가 비어 있어야 하고, 고칠 때는 주소를 바꾸지 않는다. 본문 HTML을 이때 만든다. */
export async function savePost(input: PostInput & { source?: Post["source"] }, isNew: boolean, author?: string): Promise<void> {
  const now = new Date().toISOString();
  const prev = isNew ? null : await getPostAny(input.slug);
  const html = await renderMarkdown(input.body, input.photos ?? {});
  const item = {
    // 색인(GSI1)은 이전 글 값(...prev)보다 뒤에 둔다. 앞에 두면 고칠 때 옛 카테고리 색인이 남아 카테고리를 바꿔도 목록이 안 바뀌었다(11/24).
    ...prev, ...input, PK: `POST#${input.slug}`, SK: "META", GSI1PK: `CATPOSTS#${input.category}`, GSI1SK: `${input.publishedAt}#${input.slug}`, author: (prev as { author?: string } | null)?.author ?? author, html, excerpt: input.excerpt || excerptFrom(input.body),
    createdAt: prev?.createdAt ?? now, updatedAt: now,
  };
  await ddb().send(new PutCommand({ TableName: TABLE, Item: item, ...(isNew ? { ConditionExpression: "attribute_not_exists(PK)" } : {}) }));
  await bumpContent();
}

/** 글 지우기: 글과 그 글의 댓글을 함께 지운다. */
export async function deletePost(slug: string): Promise<void> {
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p", ExpressionAttributeValues: { ":p": `POST#${slug}` }, ProjectionExpression: "PK, SK" }));
  const keys = (r.Items ?? []).map((i) => ({ PK: i.PK, SK: i.SK }));
  for (let i = 0; i < keys.length; i += 25) {
    await ddb().send(new BatchWriteCommand({ RequestItems: { [TABLE]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })) } }));
  }
  await bumpContent();
}

// ── 카테고리 ──
export async function putCategory(c: Category): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `CAT#${c.id}`, SK: "META", GSI1PK: "CATS", GSI1SK: `${pad4(c.order)}#${c.id}`, ...c } }));
  await bumpContent();
}
export async function createCategory(c: Category): Promise<boolean> {
  try {
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `CAT#${c.id}`, SK: "META", GSI1PK: "CATS", GSI1SK: `${pad4(c.order)}#${c.id}`, ...c }, ConditionExpression: "attribute_not_exists(PK)" }));
    await bumpContent();
    return true;
  } catch (e) {
    if ((e as { name?: string }).name === "ConditionalCheckFailedException") return false;
    throw e;
  }
}
export async function setCategoryFields(id: string, set: Partial<Category>, remove: (keyof Category)[] = []): Promise<void> {
  const ks = Object.keys(set);
  const names: Record<string, string> = {}, values: Record<string, unknown> = {};
  ks.forEach((k, i) => { names[`#k${i}`] = k; values[`:v${i}`] = (set as Record<string, unknown>)[k]; });
  remove.forEach((k, i) => { names[`#r${i}`] = k; });
  const expr = [ks.length ? `SET ${ks.map((_, i) => `#k${i} = :v${i}`).join(", ")}` : "", remove.length ? `REMOVE ${remove.map((_, i) => `#r${i}`).join(", ")}` : ""].filter(Boolean).join(" ");
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `CAT#${id}`, SK: "META" }, UpdateExpression: expr, ExpressionAttributeNames: names, ...(ks.length ? { ExpressionAttributeValues: values } : {}), ConditionExpression: "attribute_exists(PK)" }));
  await bumpContent();
}

/** 카테고리 지우기: 글(임시저장·예약 포함)과 하위 카테고리가 하나도 없을 때만. 부르는 쪽에서 하위 카테고리를 확인한다. */
export async function deleteCategory(id: string): Promise<"ok" | "has-posts"> {
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": `CATPOSTS#${id}` }, Limit: 1, ProjectionExpression: "PK" }));
  if (r.Items?.length) return "has-posts";
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `CAT#${id}`, SK: "META" } }));
  await bumpContent();
  return "ok";
}

// ── 메뉴 ──
export async function saveMenu(items: MenuItem[]): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "MENU", items } }));
  await bumpContent();
}

// ── 페이지(2단계까지) ──
export async function savePage(p: Omit<Page, "html" | "updatedAt">, isNew: boolean): Promise<void> {
  const html = await renderMarkdown(p.body, p.photos ?? {});
  await ddb().send(new PutCommand({
    TableName: TABLE,
    Item: { PK: `PAGE#${p.id}`, SK: "META", GSI1PK: "PAGES", GSI1SK: `${p.parent ?? "_"}#${pad4(p.order)}#${p.id}`, ...p, html, updatedAt: new Date().toISOString() },
    ...(isNew ? { ConditionExpression: "attribute_not_exists(PK)" } : {}),
  }));
  await bumpContent();
}
export async function deletePage(id: string): Promise<void> {
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `PAGE#${id}`, SK: "META" } }));
  await bumpContent();
}
