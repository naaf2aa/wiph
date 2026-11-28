import "server-only";
import { randomBytes } from "node:crypto";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { authors, bstatus, getBoards, homeNotices, listBoardPosts, type Board, type BPost } from "./boards";
import { bumpContent, memo } from "./content-cache";
import { getCategories, getPosts } from "./db";
import { thumbSrc, photoSrc } from "./media";
import { allSeries } from "./series";
import { getSettings } from "./settings";
import { fmtYmd } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import type { Zone } from "@/lib/zone";
import { getT } from "@/i18n/server";

/* 첫 화면 구성(관리 > 첫 화면). SITE/HOME { mode, blocks }
   - mode "blog": 지금처럼 블로그 최신 글 목록
   - mode "blocks": 블록을 순서대로 놓는다. 폭은 전체(full) 또는 절반(half). 휴대폰에서는 모두 한 줄
   저장한 적이 없으면 설치 마법사의 운영 형태로 처음 값을 정한다(커뮤니티형 → 커뮤니티 배치, 나머지 → 블로그) */
export const BLOCK_TYPES = ["posts", "board", "area", "notice", "popular", "qna", "series", "about"] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];
/** 블록 종류 이름은 사전 home.block.<종류> */
export type Block = { id: string; type: BlockType; width: "full" | "half"; title?: string; n?: number; view?: "list" | "photo"; cat?: string; board?: string; area?: string };
export type HomeConfig = { mode: "blog" | "blocks"; blocks: Block[] };

const bid = () => randomBytes(4).toString("hex");

/** 운영 형태별 처음 배치 */
export async function preset(kind: "community" | "mixed"): Promise<Block[]> {
  const [boards, settings] = await Promise.all([getBoards(), getSettings()]);
  const shown = boards.filter((b) => b.menu);
  const groups = settings.boardGroups ?? [];
  const blocks: Block[] = [{ id: bid(), type: "notice", width: "full", n: 3 }];
  if (kind === "mixed") blocks.push({ id: bid(), type: "posts", width: "full", n: 4, view: "photo", cat: "" });
  if (groups.length) {
    blocks.push({ id: bid(), type: "area", width: "half", n: 6, area: "" });
    for (const g of groups.slice(0, 3)) blocks.push({ id: bid(), type: "area", width: "half", n: 6, area: g.id });
  } else for (const b of shown.slice(0, 4)) blocks.push({ id: bid(), type: "board", width: "half", n: 5, board: b.id, view: b.view === "gallery" ? "photo" : "list" });
  blocks.push({ id: bid(), type: "popular", width: "half", n: 5 });
  if (boards.some((b) => b.qna)) blocks.push({ id: bid(), type: "qna", width: "half", n: 5 });
  return blocks;
}

export async function getHome(): Promise<HomeConfig> {
  if (!TABLE) return { mode: "blog", blocks: [] };
  const [row] = await memo("home", async () => {
    const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "HOME" } }));
    return [r.Item ? { mode: r.Item.mode, blocks: r.Item.blocks } : null];
  });
  if (row) return row as HomeConfig;
  return (await getSettings()).siteType === "community" ? { mode: "blocks", blocks: await preset("community") } : { mode: "blog", blocks: [] };
}

export function cleanBlocks(v: unknown): Block[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 16).filter((b) => BLOCK_TYPES.includes(b?.type)).map((b) => ({
    id: /^[a-f0-9]{8}$/.test(String(b.id)) ? String(b.id) : bid(), type: b.type as BlockType, width: b.width === "half" ? "half" : "full",
    ...(b.title ? { title: String(b.title).trim().slice(0, 30) } : {}), n: Math.min(12, Math.max(1, Math.round(Number(b.n) || 5))),
    ...(b.view === "photo" ? { view: "photo" as const } : {}), ...(typeof b.cat === "string" ? { cat: b.cat.slice(0, 64) } : {}),
    ...(typeof b.board === "string" ? { board: b.board.slice(0, 64) } : {}), ...(typeof b.area === "string" ? { area: b.area.slice(0, 64) } : {}),
  }));
}
export async function saveHome(h: HomeConfig): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "HOME", mode: h.mode, blocks: h.blocks } }));
  await bumpContent();
}

/* ── 그릴 내용 만들기 ── */
export type HomeItem = { title: string; url: string; date: string; iso: string; meta: string; excerpt?: string; img?: { src: string; width: number; height: number } | null; badge?: string; count?: number };
export type ResolvedBlock = Block & { name: string; more?: { label: string; url: string }; items: HomeItem[]; text?: string };

const visible = (p: BPost, now: number) => !p.secret && (bstatus(p, now) === "normal" || bstatus(p, now) === "expiring");
async function boardItems(z: Zone, bs: Board[], n: number, photo: boolean, now: number, pick?: (p: BPost, b: Board) => boolean): Promise<HomeItem[]> {
  const t = await getT("public");
  const lists = await Promise.all(bs.map(async (b) => (await listBoardPosts(b.id, 1).catch(() => [])).filter((p) => visible(p, now) && (!pick || pick(p, b))).map((p) => ({ p, b }))));
  const all = lists.flat().sort((a, b) => b.p.at.localeCompare(a.p.at)).slice(0, n * 3);
  const who = await authors(all.map((x) => x.p.sub));
  return all.filter((x) => !who.get(x.p.sub)?.blinded).slice(0, n).map(({ p, b }) => ({
    title: p.title, url: `/board/${b.id}/${p.no}`, date: fmtYmd(p.at, z), iso: p.at, meta: `${bs.length > 1 ? `${b.name} · ` : ""}${who.get(p.sub)?.nick ?? ""}`, count: p.cmts ?? 0,
    img: photo && p.thumb ? { src: thumbSrc(p.thumb), width: p.thumb.w, height: p.thumb.h } : null, ...(p.solved ? { badge: t("boardList.solved") } : p.poll ? { badge: t("boardForm.poll") } : {}),
  }));
}

export async function resolveBlocks(blocks: Block[]): Promise<ResolvedBlock[]> {
  const t = await getT("public");
  const z = await getZone();
  const now = Date.now();
  const [boards, cats, settings] = await Promise.all([getBoards(), getCategories(), getSettings()]);
  const shown = boards.filter((b) => b.menu);
  const groups = settings.boardGroups ?? [];
  return Promise.all(blocks.map(async (b): Promise<ResolvedBlock> => {
    const n = b.n ?? 5, photo = b.view === "photo";
    switch (b.type) {
      case "posts": {
        const cat = cats.find((c) => c.id === b.cat);
        const posts = (await getPosts(cat ? cat.id : "latest", cats)).slice(0, n);
        return { ...b, name: b.title || (cat ? cat.name : t("home.latestBlogPosts")), more: { label: t("home.more"), url: cat ? `/category/${cat.id}` : "/latest" }, items: posts.map((p) => ({
          title: p.title, url: `/posts/${p.slug}`, date: fmtYmd(p.publishedAt, z), iso: p.publishedAt, meta: cats.find((c) => c.id === p.category)?.name ?? "", excerpt: p.excerpt,
          img: photo && p.cover ? { src: photoSrc(p.cover), width: p.cover.w, height: p.cover.h } : null, ...(p.series ? { badge: t("home.part", { series: p.series, v: p.seriesNo ?? 1 }) } : {}),
        })) };
      }
      case "board": {
        const bd = boards.find((x) => x.id === b.board) ?? shown[0];
        return { ...b, name: b.title || (bd?.name ?? t("nav.boards")), more: bd ? { label: t("home.more"), url: `/board/${bd.id}` } : undefined, items: bd ? await boardItems(z, [bd], n, photo, now) : [] };
      }
      case "area": {
        const bs = shown.filter((x) => (x.group ?? "") === (b.area ?? "") || (!groups.some((g) => g.id === x.group) && !b.area));
        const label = b.area ? groups.find((g) => g.id === b.area)?.label : settings.boardsLabel || t("nav.boards");
        return { ...b, name: b.title || t("home.areaLatest", { area: label ?? t("nav.boards") }), more: bs[0] ? { label: t("home.more"), url: `/board/${bs[0].id}` } : undefined, items: await boardItems(z, bs, n, photo, now) };
      }
      case "notice": {
        const hn = await homeNotices().catch(() => ({ pinned: null, feed: [] }));
        const list = [...(hn.pinned ? [hn.pinned] : []), ...hn.feed].slice(0, n);
        return { ...b, name: b.title || t("boardList.notice"), items: list.map((x) => ({ title: x.title, url: `/notice/${encodeURIComponent(x.sk)}`, date: fmtYmd(x.at, z), iso: x.at, meta: "" })) };
      }
      case "popular": {
        // 최근 30일 게시판 글을 추천·댓글·조회로 줄 세운다(블로그 글은 조회 수를 따로 세지 않아 빼고)
        const since = new Date(now - 30 * 86400000).toISOString();
        const items = (await Promise.all(shown.map(async (bd) => (await listBoardPosts(bd.id, 1).catch(() => [])).filter((p) => visible(p, now) && p.at >= since).map((p) => ({ p, bd })))))
          .flat().sort((x, y) => score(y.p) - score(x.p)).slice(0, n * 2);
        const who = await authors(items.map((x) => x.p.sub));
        return { ...b, name: b.title || t("home.popular"), items: items.filter((x) => !who.get(x.p.sub)?.blinded).slice(0, n).map(({ p, bd }) => ({ title: p.title, url: `/board/${bd.id}/${p.no}`, date: fmtYmd(p.at, z), iso: p.at, meta: t("home.likes", { name: bd.name, likes: p.likes }), count: p.cmts ?? 0 })) };
      }
      case "qna": {
        const qs = shown.filter((x) => x.qna);
        return { ...b, name: b.title || t("home.questionsWaitingForAnswers"), more: qs[0] ? { label: t("home.qABoard"), url: `/board/${qs[0].id}` } : undefined, items: await boardItems(z, qs, n, false, now, (p) => !p.solved) };
      }
      case "series": {
        const all = [...(await allSeries()).entries()].map(([name, l]) => ({ name, l: l.filter((x) => x.status === "published" && Date.parse(x.publishedAt) <= now) })).filter((x) => x.l.length)
          .sort((a, c) => c.l.at(-1)!.publishedAt.localeCompare(a.l.at(-1)!.publishedAt)).slice(0, n);
        return { ...b, name: b.title || t("postsSlug.series2"), items: all.map(({ name, l }) => { const last = l.at(-1)!; return { title: name, url: `/posts/${last.slug}`, date: fmtYmd(last.publishedAt, z), iso: last.publishedAt, meta: t("home.partsLatestPart", { n: l.length, no: last.no, title: last.title }) }; }) };
      }
      case "about": return { ...b, name: b.title || t("home.about"), items: [] };
    }
  }));
}
const score = (p: BPost) => p.likes * 3 + (p.cmts ?? 0) * 2 + p.views / 10;
