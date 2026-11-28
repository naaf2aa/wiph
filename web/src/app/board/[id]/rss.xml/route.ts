import { getSite } from "@/lib/brand";
import { authors, bstatus, getBoard, listBoardPosts } from "@/lib/boards";
import { rss } from "@/lib/rss";
import { boardRules } from "@/lib/access";
import { getT } from "@/i18n/server";

// 게시판 최신 글. 비밀글·공개 전 글·사라진 글·가려진 글은 넣지 않는다(제목도).
export async function GET(_req: Request, ctx: RouteContext<"/board/[id]/rss.xml">) {
  const t = await getT("public");
  const { id } = await ctx.params;
  const b = await getBoard(id);
  if (!b) return new Response(t("boardIdRssxml.noSuchBoard"), { status: 404 });
  if (boardRules(b).read !== "all") return new Response(t("boardIdRssxml.thisBoardIsFor"), { status: 404 });
  const posts = await listBoardPosts(b.id, 1);
  const who = await authors(posts.map((p) => p.sub));
  const shown = posts.filter((p) => !p.secret && bstatus(p) !== "scheduled" && bstatus(p) !== "gone" && !who.get(p.sub)?.blinded);
  const sv = await getSite();
  return rss(`${b.name} · ${sv.name}`, `/board/${b.id}/rss.xml`, b.desc, shown.map((p) => ({ title: p.title, url: `/board/${b.id}/${p.no}`, date: p.publishAt ?? p.at, summary: t("boardIdRssxml.postsBy", { v: who.get(p.sub)?.nick ?? "" }) })));
}
