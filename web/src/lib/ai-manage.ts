import "server-only";
import { PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { allPostsAdmin, deletePost } from "./admin";
import { authors, bumpCmts, deleteBoardPost, getBoards } from "./boards";
import { deleteComment, listComments } from "./comments";
import { bumpContent } from "./content-cache";
import { getCategories } from "./db";
import { getT } from "@/i18n/server";

/* AI 콘텐츠 관리(관리 > 콘텐츠 > AI 정리). 관리자가 부탁을 적으면 AI가 맞는 글·댓글을 골라 이유와 함께 돌려준다.
   AI는 고르기만 한다. 지우기·비공개는 관리자가 목록을 확인하고 누른 것만 서버가 한다(기록을 남긴다).
   후보 id: 블로그 글 p:<slug>, 게시판 글 b:<게시판>:<번호>, 댓글 c:<글 열쇠>|<댓글 SK> */
export type Scope = "post" | "bpost" | "comment";
export type Candidate = { id: string; kind: Scope; where: string; who: string; at: string; title: string; text: string; href: string; stats?: string };
export const MAX_CANDIDATES = 400;
const clip = (s: string, n: number) => { const t = s.replace(/!\[[^\]]*\]\([^)]*\)/g, "[사진]") /* AI 자료 i18n-ok */.replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

export async function collectCandidates(scope: Scope[], days: number): Promise<Candidate[]> {
  const since = days > 0 ? new Date(Date.now() - days * 86400000).toISOString() : "";
  const out: Candidate[] = [];
  const [posts, cats, boards] = await Promise.all([allPostsAdmin(), getCategories(), getBoards()]);
  const catName = (id: string) => cats.find((c) => c.id === id)?.name ?? id;
  const t = await getT("admin");
  const recentPosts = posts.filter((p) => p.publishedAt >= since);
  if (scope.includes("post")) for (const p of recentPosts) out.push({ id: `p:${p.slug}`, kind: "post", where: `${t("aim.wherePost", { cat: catName(p.category) })}${p.status === "draft" ? ` · ${t("aim.draft")}` : ""}`, who: t("aim.operator"), at: p.publishedAt, title: p.title, text: clip(p.body, 300), href: `/posts/${p.slug}` });
  // 게시판 글(게시판마다 최근 300개까지, 본문 포함)
  const bposts: { board: string; boardName: string; no: number; title: string; body: string; sub: string; at: string; views: number; likes: number; cmts: number; solved?: boolean; qna?: boolean }[] = [];
  if (scope.includes("bpost") || scope.includes("comment")) {
    for (const b of boards) {
      const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": `BOARD#${b.id}`, ":s": "POST#" }, ScanIndexForward: false, Limit: 300 }));
      for (const i of r.Items ?? []) if (String(i.at) >= since) bposts.push({ board: b.id, boardName: b.name, no: Number(i.no), title: String(i.title), body: String(i.body ?? ""), sub: String(i.sub), at: String(i.at), views: Number(i.views ?? 0), likes: Number(i.likes ?? 0), cmts: Number(i.cmts ?? 0), qna: !!b.qna, solved: !!i.solved });
    }
  }
  const comments: { pk: string; sk: string; sub: string; text: string; at: string; where: string; title: string; href: string }[] = [];
  if (scope.includes("comment")) {
    const targets = [
      ...posts.filter((p) => p.status === "published").map((p) => ({ pk: `POST#${p.slug}`, where: t("aim.wherePostComment", { cat: catName(p.category) }), title: p.title, href: `/posts/${p.slug}` })),
      ...bposts.filter((p) => p.cmts > 0).map((p) => ({ pk: `BPOST#${p.board}#${p.no}`, where: t("aim.whereBoardComment", { board: p.boardName }), title: p.title, href: `/board/${p.board}/${p.no}` })),
    ];
    for (const t of targets) {
      if (comments.length >= MAX_CANDIDATES) break;
      for (const c of await listComments(t.pk)) if (!c.deleted && c.at >= since) comments.push({ pk: t.pk, sk: c.sk, sub: c.sub, text: c.text, at: c.at, where: t.where, title: t.title, href: t.href });
    }
  }
  const who = await authors([...bposts.map((p) => p.sub), ...comments.map((c) => c.sub)]);
  const nick = (s: string) => who.get(s)?.nick ?? t("aim.member");
  if (scope.includes("bpost")) for (const p of bposts) out.push({ id: `b:${p.board}:${p.no}`, kind: "bpost", where: p.boardName, who: nick(p.sub), at: p.at, title: p.title, text: clip(p.body, 300), href: `/board/${p.board}/${p.no}`, stats: `${t("aim.stats", { views: p.views, likes: p.likes, cmts: p.cmts })}${p.qna ? ` · ${t(p.solved ? "aim.qSolved" : "aim.qOpen")}` : ""}` });
  for (const c of comments) out.push({ id: `c:${c.pk}|${c.sk}`, kind: "comment", where: c.where, who: nick(c.sub), at: c.at, title: t("aim.commentOn", { title: c.title }), text: clip(c.text, 300), href: c.href });
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_CANDIDATES);
}

/** AI에 넘길 한 줄씩(JSON 줄) */
export const toLines = (cs: Candidate[]) => cs.map((c) => JSON.stringify({ id: c.id, 종류: c.kind === "post" ? "블로그 글" : c.kind === "bpost" ? "게시판 글" : "댓글", 곳: c.where, 쓴이: c.who, 날짜: c.at.slice(0, 10), 제목: c.title, 내용: c.text, ...(c.stats ? { 반응: c.stats } : {}) })).join("\n"); // AI 프롬프트 i18n-ok

/** 관리자가 고른 것만 처리한다. 돌려주는 값: 처리한 수, 못 한 id */
export async function applyOp(op: "delete" | "unpublish", ids: string[], by: string): Promise<{ done: number; failed: string[] }> {
  let done = 0; const failed: string[] = [];
  for (const id of ids.slice(0, 200)) {
    try {
      if (id.startsWith("p:")) {
        const slug = id.slice(2);
        if (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(slug)) throw new Error("bad");
        if (op === "delete") await deletePost(slug);
        else { await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `POST#${slug}`, SK: "META" }, UpdateExpression: "SET #s = :d", ConditionExpression: "attribute_exists(PK)", ExpressionAttributeNames: { "#s": "status" }, ExpressionAttributeValues: { ":d": "draft" } })); }
      } else if (id.startsWith("b:")) {
        if (op !== "delete") throw new Error("bad");
        const [, board, no] = id.split(":");
        await deleteBoardPost(board, Number(no));
      } else if (id.startsWith("c:")) {
        if (op !== "delete") throw new Error("bad");
        const [pk, sk] = id.slice(2).split("|");
        if (!/^(POST#|BPOST#)/.test(pk) || !sk?.startsWith("CMT#")) throw new Error("bad");
        const n = await deleteComment(pk, sk);
        const m = /^BPOST#([^#]+)#(\d+)$/.exec(pk);
        if (m && n) await bumpCmts(m[1], Number(m[2]), -n);
      } else throw new Error("bad");
      done++;
    } catch { failed.push(id); }
  }
  await bumpContent();
  const at = new Date().toISOString();
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `ADMINLOG#${at.slice(0, 7)}`, SK: `${at}#ai-manage`, by, op, ids: ids.slice(0, 200), done, failed, at, ttl: Math.floor(Date.now() / 1000) + 400 * 86400 } }));
  return { done, failed };
}
