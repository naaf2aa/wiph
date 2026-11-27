/* eslint-disable @next/next/no-img-element -- 갤러리 썸네일: 이미 웹용으로 바꾼 사진(640px)을 그대로 쓴다 */
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { bstatus, type BPost, type Notice } from "@/lib/boards";
import { kstMdhm, kstShort } from "@/lib/kst";
import { thumbSrc } from "@/lib/media";

/* 게시판 글 목록(목록 화면과 글 화면 아래 같이 쓴다). currentNo가 있으면 지금 보는 글 줄을 표시한다. */
function flags(p: BPost, now: number) {
  const st = bstatus(p, now);
  if (st === "scheduled" && p.expireAt) return <span className="timed"><Icon name="lock" />공개 {kstMdhm(p.publishAt!)} · 사라짐 {kstMdhm(p.expireAt).slice(6)}</span>;
  if (st === "scheduled") return <span className="timed">{kstMdhm(p.publishAt!)} 공개</span>;
  if (st === "expiring") return <span className="timed soon">{kstMdhm(p.expireAt!)}에 사라짐</span>;
  if (st === "gone") return <span className="timed">사라진 글</span>;
  return null;
}

export function BoardList({ boardId, posts, notices, who, hidden, now, page, pages, link, currentNo, currentNotice, caption, view }: {
  boardId: string; posts: BPost[]; notices: Notice[]; who: Map<string, { nick: string; blinded?: boolean }>; hidden: (p: BPost) => boolean;
  now: number; page: number; pages: number; link: (n: number) => string; currentNo?: number; currentNotice?: string; caption?: string; view?: "list" | "gallery";
}) {
  const pager = pages > 1 && (
    <nav className="pager" aria-label="페이지">
      {page > 1 && <Link href={link(page - 1)} aria-label="이전 페이지"><Icon name="left" /></Link>}
      {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => Math.abs(n - page) <= 4 || n === 1 || n === pages).map((n) => n === page ? <span key={n} aria-current="page">{n}</span> : <Link key={n} href={link(n)}>{n}</Link>)}
      {page < pages && <Link href={link(page + 1)} aria-label="다음 페이지"><Icon name="right" /></Link>}
    </nav>
  );
  // 갤러리: 공지는 위에 줄로, 글은 첫 사진 바둑판(사진 없는 글은 제목 칸)
  if (view === "gallery") return (
    <>
      {notices.length > 0 && (
        <ul className="bg-notices">
          {notices.map((n) => <li key={n.sk}><span className="pin-tag">{n.scope === "all" ? "전체 공지" : "공지"}</span><Link href={`/notice/${encodeURIComponent(n.sk)}?b=${boardId}`}>{n.title}</Link></li>)}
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
                <span className="bg-t">{blind ? "가려진 글" : p.title}{!blind && !!p.cmts && <span className="cc"> [{p.cmts}]</span>}</span>
                <span className="bg-m">{who.get(p.sub)?.nick ?? ""} · {kstShort(p.at, now)}{p.likes > 0 && ` · 추천 ${p.likes}`}{p.ai && <span className={`ai-badge ${p.ai}`}>{p.ai === "write" ? "AI 작성" : "AI 도움"}</span>}{flags(p, now)}</span>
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
          <thead><tr><th scope="col">번호</th><th scope="col">제목</th><th scope="col">글쓴이</th><th scope="col">날짜</th><th scope="col" className="c-v">조회</th><th scope="col" className="c-l">추천</th></tr></thead>
          <tbody>
            {notices.map((n) => (
              <tr className={`pin${n.sk === currentNotice ? " current" : ""}`} key={n.sk} aria-current={n.sk === currentNotice ? "page" : undefined}>
                <td className="c-num">{n.sk === currentNotice ? <span className="now-tag">보는 글</span> : <span className="pin-tag">공지</span>}</td>
                <td className="c-title"><span className="pin-tag" style={{ marginRight: 8 }}>{n.scope === "all" ? "전체 공지" : "공지"}</span><Link href={`/notice/${encodeURIComponent(n.sk)}?b=${boardId}`}>{n.title}</Link></td>
                <td className="c-who">{who.get(n.sub)?.nick ?? "운영진"}</td>
                <td className="c-date">{kstShort(n.at, now)}</td><td className="c-v" /><td className="c-l" />
              </tr>
            ))}
            {posts.map((p) => {
              const st = bstatus(p, now), blind = hidden(p), cur = p.no === currentNo;
              return (
                <tr key={p.no} className={`${st === "gone" ? "gone" : ""}${cur ? " current" : ""}`} aria-current={cur ? "page" : undefined}>
                  <td className="c-num">{cur ? <span className="now-tag">보는 글</span> : p.no}</td>
                  <td className="c-title">
                    <Link href={`/board/${boardId}/${p.no}${page > 1 ? `?page=${page}` : ""}`}>{blind ? <span className="blinded">작성자가 보안 설정(OTP)을 마치지 않아 가려진 글이에요</span> : p.title}</Link>
                    {!blind && !!p.cmts && st !== "gone" && st !== "scheduled" && <span className="cc">[{p.cmts}]</span>}
                    <span className="flags">{p.secret && <Icon name="lock" label="비밀글" />}{p.ai && <span className={`ai-badge ${p.ai}`}>{p.ai === "write" ? "AI 작성" : "AI 도움"}</span>}{p.poll && <span className="poll-flag">투표</span>}{p.solved && <span className="solved-flag">해결됨</span>}{blind ? <span className="timed">블라인드</span> : flags(p, now)}</span>
                  </td>
                  <td className="c-who">{who.get(p.sub)?.nick ?? ""}</td>
                  <td className="c-date">{kstShort(p.at, now)}</td>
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
