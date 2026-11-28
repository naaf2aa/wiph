import "server-only";
import { allPostsAdmin } from "./admin";
import { getBoard, getBoardPost } from "./boards";
import { listComments } from "./comments";
import { getCategories } from "./db";
import { getWork, listWorks } from "./work";
import { getT } from "@/i18n/server";

/* AI로 작성: 내 기록을 자료로 쓰기. 지난 글(블로그), 반응(글에 달린 댓글), 지난 작업(지우지 않은 작업의 초안).
   넣는 순간의 내용을 글 자료로 복사해 둔다(S3 work/). 나중에 원래 글이 바뀌어도 자료는 그대로다.
   - 반응: 댓글 쓴 사람의 닉네임은 "독자 1, 2…"로 바꿔 AI에 보낸다(글쓴이 본인은 "글쓴이").
   - 지난 작업: 아직 남기거나 빼지 않은 AI 덧붙임(⟦ ⟧)은 [AI 덧붙임: …]으로 바꿔, AI가 글쓴이의 말로 착각하지 않게 한다. */
export type RecordKind = "post" | "reply" | "work";
export type RecordRow = { kind: RecordKind; ref: string; title: string; meta: string; at: string; n?: number; series?: string; seriesNo?: number };

const ymd = (iso: string) => iso.slice(0, 10).replace(/-/g, ".");
type TA = Awaited<ReturnType<typeof getT<"admin">>>;
const photoLine = (t: TA, md: string, caps: Record<string, string>) => md.replace(/^!\[\]\(photo:(\w+)\)\s*$/gm, (_, id: string) => `[${t("rec.photo")}${caps[id] ? `: ${caps[id]}` : ""}]`);

/** 고를 수 있는 기록 목록. 반응은 댓글이 하나라도 있는 블로그 글만 */
export async function listRecords(sub: string, exceptWork?: string): Promise<RecordRow[]> {
  const [posts, cats, works] = await Promise.all([allPostsAdmin(), getCategories(), listWorks(sub)]);
  const catName = (id: string) => cats.find((c) => c.id === id)?.name ?? "";
  const t = await getT("admin");
  const rows: RecordRow[] = posts.slice(0, 200).map((p) => ({ kind: "post", ref: p.slug, title: p.title, meta: `${p.series ? `${t("rec.series", { series: p.series, no: p.seriesNo ?? 1 })} · ` : ""}${p.status === "draft" ? t("aim.draft") : catName(p.category)} · ${ymd(p.publishedAt)}`, at: p.publishedAt, ...(p.series ? { series: p.series, seriesNo: p.seriesNo ?? 1 } : {}) }));
  const published = posts.filter((p) => p.status === "published").slice(0, 80);
  const counts = await Promise.all(published.map(async (p) => (await listComments(`POST#${p.slug}`)).filter((c) => !c.deleted && !c.bot).length));
  published.forEach((p, i) => { if (counts[i]) rows.push({ kind: "reply", ref: `post:${p.slug}`, title: p.title, meta: `${t("rec.comments", { n: counts[i] })} · ${ymd(p.publishedAt)}`, at: p.publishedAt, n: counts[i] }); });
  for (const w of works) if (w.id !== exceptWork) rows.push({ kind: "work", ref: w.id, title: w.title, meta: `${w.status === "published" ? t("rec.workPublished") : t("rec.workWriting")} · ${ymd(w.updatedAt)}`, at: w.updatedAt });
  return rows;
}

/** 자료로 넣을 이름과 본문 */
export async function recordText(sub: string, kind: RecordKind, ref: string): Promise<{ name: string; text: string; source: string } | null> {
  const t = await getT("admin");
  if (kind === "post") {
    const p = (await allPostsAdmin()).find((x) => x.slug === ref);
    if (!p) return null;
    const caps = Object.fromEntries(Object.entries(p.photos ?? {}).map(([k, v]) => [k, v.cap ?? ""]));
    return { name: `${t("ws.kind.post")} · ${p.title}`, source: `/posts/${p.slug}`, text: `# ${p.title}\n(${p.status === "draft" ? t("rec.myDraft") : t("rec.myPublished", { date: ymd(p.publishedAt) })})\n\n${photoLine(t, p.body, caps)}` };
  }
  if (kind === "reply") {
    const [type, a, n] = ref.split(":");
    let pk = "", title = "", body = "", owner = "";
    if (type === "post") {
      const p = (await allPostsAdmin()).find((x) => x.slug === a);
      if (!p) return null;
      pk = `POST#${p.slug}`; title = p.title; body = p.excerpt; owner = (p as { author?: string }).author ?? sub;
    } else if (type === "bpost") {
      const b = await getBoard(a); const p = b && (await getBoardPost(b.id, Number(n)));
      if (!b || !p || p.secret) return null;
      pk = `BPOST#${b.id}#${p.no}`; title = p.title; owner = p.sub;
    } else return null;
    const list = (await listComments(pk)).filter((c) => !c.deleted && !c.bot); // AI 회원 댓글은 독자 반응이 아니라서 뺀다
    if (!list.length) return null;
    const alias = new Map<string, string>();
    const who = (s: string) => (s === owner || s === sub ? t("rec.author") : (alias.get(s) ?? (alias.set(s, t("rec.reader", { n: alias.size + 1 })), alias.get(s)!)));
    const tops = list.filter((c) => !c.parent);
    const lines = tops.flatMap((x) => [`- ${who(x.sub)}: ${x.text.replace(/\s+/g, " ")}`, ...list.filter((c) => c.parent === x.sk).map((r) => `  ↳ ${who(r.sub)}: ${r.text.replace(/\s+/g, " ").replace(/@\S+\s*/g, "")}`)]);
    return { name: `${t("ws.kind.reply")} · ${title}`, source: type === "post" ? `/posts/${a}` : `/board/${a}/${n}`, text: `${t("rec.reactions", { title, n: list.length })}${body ? `\n${t("rec.summary", { body })}` : ""}\n\n${lines.join("\n")}` };
  }
  if (kind === "work") {
    const w = await getWork(sub, ref);
    if (!w || !w.draft.trim()) return null;
    const title = w.title || w.suggestedTitle || t("workspace.untitledWork");
    const draft = w.draft.replace(/⟦([\s\S]*?)⟧/g, `[${t("rec.aiAdded")}: $1]`).replace(/^!\[\]\(photo:(\w+)\)\s*$/gm, `[${t("rec.photo")}]`);
    return { name: `${t("ws.kind.work")} · ${title}`, source: `work:${w.id}`, text: `# ${title}\n(${t("rec.pastDraft", { date: ymd(w.updatedAt) })}${w.status === "published" ? `, ${t("rec.published")}` : ""})\n\n${draft}` };
  }
  return null;
}
