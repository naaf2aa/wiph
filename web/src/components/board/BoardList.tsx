/* eslint-disable @next/next/no-img-element -- 갤러리 썸네일: 이미 웹용으로 바꾼 사진(640px)을 그대로 쓴다 */
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { bstatus, type BPost, type Notice } from "@/lib/boards";
import { thumbSrc } from "@/lib/media";
import { fmtHm, fmtMdhm, fmtShort, type Zone } from "@/lib/zone";
import { getT } from "@/i18n/server";

/* 게시판 글 목록(목록 화면과 글 화면 아래 같이 쓴다). currentNo가 있으면 지금 보는 글 줄을 표시한다. */
function flags(p: BPost, now: number, z: Zone, t: Awaited<ReturnType<typeof getT<"public">>>) {
  const st = bstatus(p, now);
  if (st === "scheduled" && p.expireAt) return <span className="timed"><Icon name="lock" />{t("boardList.schedExp", { at: fmtMdhm(p.publishAt!, z), gone: fmtHm(p.expireAt, z) })}</span>;
  if (st === "scheduled") return <span className="timed">{t("boardList.sched", { at: fmtMdhm(p.publishAt!, z) })}</span>;
  if (st === "expiring") return <span className="timed soon">{t("boardList.expiring", { at: fmtMdhm(p.expireAt!, z) })}</span>;
  if (st === "gone") return <span className="timed">{t("boardList.gone")}</span>;
  return null;
}

export async function BoardList({ z, boardId, posts, notices, who, hidden, now, page, pages, link, currentNo, currentNotice, caption, view }: {
  z: Zone; boardId: string; posts: BPost[]; notices: Notice[]; who: Map<string, { nick: string; blinded?: boolean }>; hidden: (p: BPost) => boolean;
  now: number; page: number; pages: number; link: (n: number) => string; currentNo?: number; currentNotice?: string; caption?: string; view?: "list" | "gallery";
}) {
  const t = await getT("public");
  const pager = pages > 1 && (
    <nav className="pager" aria-label={t("boardList.pages")}>
      {page > 1 && <Link href={link(page - 1)} aria-label={t("boardList.previousPage")}><Icon name="left" /></Link>}
      {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => Math.abs(n - page) <= 4 || n === 1 || n === pages).map((n) => n === page ? <span key={n} aria-current="page">{n}</span> : <Link key={n} href={link(n)}>{n}</Link>)}
      {page < pages && <Link href={link(page + 1)} aria-label={t("boardList.nextPage")}><Icon name="right" /></Link>}
    </nav>
  );
  // 갤러리: 공지는 위에 줄로, 글은 첫 사진 바둑판(사진 없는 글은 제목 칸)
  if (view === "gallery") return (
    <>
      {notices.length > 0 && (
        <ul className="bg-notices">
          {notices.map((n) => <li key={n.sk}><span className="pin-tag">{n.scope === "all" ? t("boardList.siteNotice") : t("boardList.notice")}</span><Link href={`/notice/${encodeURIComponent(n.sk)}?b=${boardId}`}>{n.title}</Link></li>)}
        </ul>
      )}
      <ul className="bgrid">
        {posts.map((p) => {
          const st = bstatus(p, now), blind = hidden(p), cur = p.no === currentNo;
          const showPhoto = p.thumb && !blind && !p.secret && st !== "gone" && st !== "scheduled";
          return (
            <li key={p.no} className={`${cur ? "current" : ""}${st === "gone" ? " gone" : ""}`}>
              <Link href={`/board/${boardId}/${p.no}${page > 1 ? `?page=${page}` : ""}`} aria-current={cur ? "page" : undefined}>
                <span className="bg-ph">{showPhoto ? <img src={thumbSrc(p.thumb!)} width={p.thumb!.w} height={p.thumb!.h} alt="" loading="lazy" decoding="async" /> : <span className="bg-none">{p.secret ? <Icon name="lock" /> : p.no}</span>}</span>
                <span className="bg-t">{blind ? t("boardList.hiddenPost") : p.title}{!blind && !!p.cmts && <span className="cc"> [{p.cmts}]</span>}</span>
                <span className="bg-m">{who.get(p.sub)?.nick ?? ""} · {fmtShort(p.at, z, now)}{p.likes > 0 && t("boardList.likes", { likes: p.likes })}{p.ai && <span className={`ai-badge ${p.ai}`}>{p.ai === "write" ? t("aiBadge.write") : t("aiBadge.help")}</span>}{flags(p, now, z, t)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {caption && <p className="hint bg-cap">{caption}</p>}
      {pager}
    </>
  );
  return (
    <>
      <div className="btable-wrap">
        <table className="btable">
          {caption && <caption className="hint" style={{ captionSide: "bottom", textAlign: "left", paddingTop: 10 }}>{caption}</caption>}
          <thead><tr><th scope="col">{t("boardList.no")}</th><th scope="col">{t("boardForm.title")}</th><th scope="col">{t("boardList.author")}</th><th scope="col">{t("boardList.date")}</th><th scope="col" className="c-v">{t("boardList.views")}</th><th scope="col" className="c-l">{t("boardList.likes2")}</th></tr></thead>
          <tbody>
            {notices.map((n) => (
              <tr className={`pin${n.sk === currentNotice ? " current" : ""}`} key={n.sk} aria-current={n.sk === currentNotice ? "page" : undefined}>
                <td className="c-num">{n.sk === currentNotice ? <span className="now-tag">{t("boardList.currentPost")}</span> : <span className="pin-tag">{t("boardList.notice")}</span>}</td>
                <td className="c-title"><span className="pin-tag" style={{ marginRight: 8 }}>{n.scope === "all" ? t("boardList.siteNotice") : t("boardList.notice")}</span><Link href={`/notice/${encodeURIComponent(n.sk)}?b=${boardId}`}>{n.title}</Link></td>
                <td className="c-who">{who.get(n.sub)?.nick ?? t("grade.staff")}</td>
                <td className="c-date">{fmtShort(n.at, z, now)}</td><td className="c-v" /><td className="c-l" />
              </tr>
            ))}
            {posts.map((p) => {
              const st = bstatus(p, now), blind = hidden(p), cur = p.no === currentNo;
              return (
                <tr key={p.no} className={`${st === "gone" ? "gone" : ""}${cur ? " current" : ""}`} aria-current={cur ? "page" : undefined}>
                  <td className="c-num">{cur ? <span className="now-tag">{t("boardList.currentPost")}</span> : p.no}</td>
                  <td className="c-title">
                    <Link href={`/board/${boardId}/${p.no}${page > 1 ? `?page=${page}` : ""}`}>{blind ? <span className="blinded">{t("boardList.hiddenBecauseTheAuthor")}</span> : p.title}</Link>
                    {!blind && !!p.cmts && st !== "gone" && st !== "scheduled" && <span className="cc">[{p.cmts}]</span>}
                    <span className="flags">{p.secret && <Icon name="lock" label={t("boardList.privatePost")} />}{p.ai && <span className={`ai-badge ${p.ai}`}>{p.ai === "write" ? t("aiBadge.write") : t("aiBadge.help")}</span>}{p.poll && <span className="poll-flag">{t("boardForm.poll")}</span>}{p.solved && <span className="solved-flag">{t("boardList.solved")}</span>}{blind ? <span className="timed">{t("boardList.blinded")}</span> : flags(p, now, z, t)}</span>
                  </td>
                  <td className="c-who">{who.get(p.sub)?.nick ?? ""}</td>
                  <td className="c-date">{fmtShort(p.at, z, now)}</td>
                  <td className="c-v">{st === "scheduled" || blind ? "-" : p.views}</td>
                  <td className="c-l">{st === "scheduled" || blind ? "-" : p.likes}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pager}
    </>
  );
}
