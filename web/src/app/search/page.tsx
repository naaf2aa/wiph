import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { authors, bstatus, getBoards, searchBoardPosts } from "@/lib/boards";
import { getCategories, getPages, getPosts } from "@/lib/db";
import { fmtShort, fmtYmd } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const tt = await getT("public");
  return { title: tt("shell.search"), robots: { index: false } };
}

const plain = (s: string) => s.replace(/!\[\]\(photo:\w+\)/g, " ").replace(/```[\s\S]*?```/g, " ").replace(/[#*_`>[\]()-]/g, " ").replace(/\s+/g, " ");
function Hl({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}
/** 본문에서 찾은 낱말 앞뒤만 잘라 보여 준다 */
function snippet(body: string, q: string) {
  const t = plain(body), i = t.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return "";
  const s = Math.max(0, i - 30);
  return `${s ? "…" : ""}${t.slice(s, i + q.length + 50).trim()}…`;
}
const nowMs = () => Date.now();

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const tt = await getT("public");
  const z = await getZone();
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 40);
  let blog: { slug: string; title: string; ex: string; date: string; cat: string }[] = [];
  let board: { href: string; title: string; who: string; date: string; where: string }[] = [];
  let pages: { href: string; title: string; ex: string }[] = [];
  if (q.length >= 1) {
    const ql = q.toLowerCase();
    const [cats, allPages, boards] = await Promise.all([getCategories(), getPages(), getBoards()]);
    const posts = (await Promise.all(cats.filter((c) => !c.parent).map((c) => getPosts(c.id, cats)))).flat();
    blog = posts.filter((p) => `${p.title} ${p.excerpt} ${plain(p.body)}`.toLowerCase().includes(ql))
      .map((p) => ({ slug: p.slug, title: p.title, ex: p.title.toLowerCase().includes(ql) || p.excerpt.toLowerCase().includes(ql) ? p.excerpt : snippet(p.body, q), date: fmtYmd(p.publishedAt, z), cat: cats.find((c) => c.id === p.category)?.name ?? "" }));
    pages = allPages.filter((p) => `${p.title} ${plain(p.body)}`.toLowerCase().includes(ql)).map((p) => ({ href: p.parent ? `/${p.parent}/${p.id}` : `/${p.id}`, title: p.title, ex: snippet(p.body, q) }));
    const now = nowMs();
    const found = (await Promise.all(boards.map(async (b) => (await searchBoardPosts(b.id, q, "title", () => "")).map((p) => ({ b, p }))))).flat()
      .filter(({ p }) => !p.secret && bstatus(p, now) !== "scheduled");
    const who = await authors(found.map((x) => x.p.sub));
    board = found.filter(({ p }) => !who.get(p.sub)?.blinded).map(({ b, p }) => ({ href: `/board/${b.id}/${p.no}`, title: p.title, who: who.get(p.sub)?.nick ?? "", date: fmtShort(p.at, z, now), where: tt("search.text", { name: b.name, no: p.no }) }));
  }
  const total = blog.length + board.length + pages.length;
  return (
    <>
      <div className="list-head"><div><h1>{tt("shell.search")}</h1><p>{tt("search.searchesBlogPostsIncluding")}</p></div></div>
      <form className="board-search" role="search" action="/search" style={{ margin: "0 0 32px" }}>
        <input type="search" name="q" defaultValue={q} placeholder={tt("search.wordsToFind")} aria-label={tt("shell.searchLabel")} autoFocus />
        <button type="submit" className="btn solid"><Icon name="search" />{tt("shell.searchGo")}</button>
      </form>
      {q && !total && <div className="empty"><span>&ldquo;{tt("search.tryFewerWordsOr", { q })}</span></div>}
      {blog.length > 0 && <section className="sgroup"><h2>{tt("search.blogPosts")} <span className="n num">{blog.length}</span></h2><div className="rows">
        {blog.slice(0, 30).map((p) => <Link key={p.slug} className="row" href={`/posts/${p.slug}`}><span className="num">{p.date}</span><span><b><Hl text={p.title} q={q} /></b><span className="ex"><Hl text={p.ex} q={q} /></span></span><span className="cat">{p.cat}</span></Link>)}
      </div></section>}
      {pages.length > 0 && <section className="sgroup"><h2>{tt("boardList.pages")} <span className="n num">{pages.length}</span></h2><div className="rows">
        {pages.map((p) => <Link key={p.href} className="row" href={p.href}><span className="num">{tt("boardList.pages")}</span><span><b><Hl text={p.title} q={q} /></b><span className="ex"><Hl text={p.ex} q={q} /></span></span><span className="cat" /></Link>)}
      </div></section>}
      {board.length > 0 && <section className="sgroup"><h2>{tt("search.boardPosts")} <span className="n num">{board.length}</span></h2><div className="rows">
        {board.slice(0, 30).map((p) => <Link key={p.href} className="row" href={p.href}><span className="num">{p.date}</span><span><b><Hl text={p.title} q={q} /></b><span className="ex">{p.who}</span></span><span className="cat">{p.where}</span></Link>)}
      </div></section>}
    </>
  );
}
