import "server-only";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { CATEGORIES, MENU, POSTS } from "./fixtures";
import type { Category, MenuItem, Page, Post } from "./types";
import { memo } from "./content-cache";

// TABLE_NAME이 있으면 DynamoDB, 없으면 예시 데이터(로컬 개발). 키 설계는 docs/data-model.md.
const TABLE = process.env.TABLE_NAME;
const doc = TABLE ? DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } }) : null;

const KEYS = ["PK", "SK", "GSI1PK", "GSI1SK"];
const strip = <T,>(item: Record<string, unknown>): T =>
  Object.fromEntries(Object.entries(item).filter(([k]) => !KEYS.includes(k))) as T;

export async function getCategories(): Promise<Category[]> {
  if (!doc) return [...CATEGORIES].sort((a, b) => a.order - b.order);
  return memo("cats", async () => {
    const r = await doc.send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "CATS" } }));
    return (r.Items ?? []).map((i) => strip<Category>(i));
  });
}

export async function getMenu(): Promise<MenuItem[]> {
  if (!doc) return MENU;
  return memo("menu", async () => {
    const r = await doc.send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "MENU" } }));
    // 메뉴를 한 번도 저장하지 않은 새 설치: 최신 글·아카이브만(카테고리·게시판은 설치 마법사가 넣는다)
    return (r.Item?.items as MenuItem[]) ?? [{ key: "latest", show: true }, { key: "archive", show: true }];
  });
}

const visible = (p: Post, now: number) => p.status === "published" && Date.parse(p.publishedAt) <= now;

async function postsInCategoryOnly(id: string): Promise<Post[]> {
  const now = Date.now();
  if (!doc) return POSTS.filter((p) => p.category === id && visible(p, now));
  // 1MB를 넘으면 DynamoDB가 나눠 주므로 끝까지 받는다.
  const all = await memo(`catposts:${id}`, async () => {
    const out: Post[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r = await doc.send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": `CATPOSTS#${id}` }, ScanIndexForward: false, ExclusiveStartKey: start }));
      out.push(...(r.Items ?? []).map((i) => strip<Post>(i)));
      start = r.LastEvaluatedKey;
    } while (start);
    return out;
  });
  return all.filter((p) => visible(p, now));
}

const byNewest = (a: Post, b: Post) => b.publishedAt.localeCompare(a.publishedAt);

export function isArchived(cats: Category[], id: string): boolean {
  const c = cats.find((x) => x.id === id);
  if (!c) return false;
  return !!(c.archivedAt || (c.parent && cats.find((x) => x.id === c.parent)?.archivedAt));
}

/** 카테고리 글 목록. 상위 카테고리는 하위 카테고리 글을 합친다. "latest"는 보관되지 않은 전체. */
export async function getPosts(category: string, cats?: Category[]): Promise<Post[]> {
  const all = cats ?? (await getCategories());
  const ids = category === "latest"
    ? all.filter((c) => !isArchived(all, c.id)).map((c) => c.id)
    : [category, ...all.filter((c) => c.parent === category && (isArchived(all, category) || !c.archivedAt)).map((c) => c.id)];
  // 상위 카테고리 목록에는 아카이브로 보낸 하위 카테고리 글을 넣지 않는다(상위째 보관됐으면 모두 넣는다).
  const lists = await Promise.all(ids.map(postsInCategoryOnly));
  return lists.flat().sort(byNewest);
}

export async function getPost(slug: string): Promise<Post | null> {
  if (!doc) {
    const p = POSTS.find((x) => x.slug === slug);
    return p && visible(p, Date.now()) ? p : null;
  }
  const r = await doc.send(new GetCommand({ TableName: TABLE, Key: { PK: `POST#${slug}`, SK: "META" } }));
  const p = r.Item ? strip<Post>(r.Item) : null;
  return p && visible(p, Date.now()) ? p : null;
}

/** 페이지 전체(메뉴와 페이지 화면에서 쓴다) */
export async function getPages(): Promise<Page[]> {
  if (!doc) return [];
  return memo("pages", async () => {
    const r = await doc.send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "PAGES" } }));
    return (r.Items ?? []).map((i) => strip<Page>(i)).sort((a, b) => a.order - b.order);
  });
}
