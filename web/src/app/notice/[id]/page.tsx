import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { NavCurrent } from "@/components/chrome";
import { BoardList } from "@/components/board/BoardList";
import { NoticeTools } from "@/components/board/NoticeTools";
import { ShareButton } from "@/components/board/ShareButton";
import { currentUser, requireStaff } from "@/lib/auth/session";
import { OTP_REQUIRED } from "@/lib/auth/users";
import { authors, getBoards, getNotice, listBoardPosts, noticesFor, PER_PAGE, type BPost } from "@/lib/boards";
import { kstYmdHm } from "@/lib/kst";
import { fillMedia } from "@/lib/media";

export async function generateMetadata({ params }: PageProps<"/notice/[id]">): Promise<Metadata> {
  const n = await getNotice(decodeURIComponent((await params).id));
  return { title: n?.title ?? "공지" };
}

const nowMs = () => Date.now();

/* 공지: 게시판 글과 같은 모양(댓글·추천은 없음). 아래에 게시판 목록(전체 공지는 들어온 게시판, 없으면 첫 게시판). */
export default async function NoticePage({ params, searchParams }: PageProps<"/notice/[id]">) {
  const n = await getNotice(decodeURIComponent((await params).id));
  if (!n) notFound();
  const sp = await searchParams;
  const [boards, who, staff, me] = await Promise.all([getBoards(), authors([n.sub]), requireStaff().catch(() => null), currentUser().catch(() => null)]);
  const home = n.scope === "home" || n.scope === "feed"; // 최신 글에 고정·발행한 공지는 게시판 목록을 붙이지 않는다
  const board = home ? undefined : boards.find((b) => b.id === n.scope) ?? boards.find((b) => b.id === sp.b) ?? boards[0];
  const back = board ? `/board/${board.id}` : "/";
  const edit = sp.edit === "1";
  const now = nowMs();
  let list: BPost[] = [], notices: Awaited<ReturnType<typeof noticesFor>> = [], lwho = new Map<string, { nick: string; blinded: boolean }>();
  if (board) {
    [list, notices] = await Promise.all([listBoardPosts(board.id, 1), noticesFor(board.id)]);
    lwho = await authors([...list.map((x) => x.sub), ...notices.map((x) => x.sub)]);
  }
  const mstaff = !!me && OTP_REQUIRED(me.user.grade) && me.session.otpVerified;
  const lhidden = (x: BPost) => !!lwho.get(x.sub)?.blinded && !(me && (me.user.sub === x.sub || mstaff));
  return (
    <article className="bpost">
      {board && <NavCurrent href={`/board/${board.id}`} />}
      <header className="bpost-head">
        <Link className="bpost-board" href={back}><Icon name="left" />{board?.name ?? "최신 글"}</Link>
        <h1>{n.title}</h1>
        <div className="bpost-meta">
          <span className="pin-tag">{n.scope === "all" ? "전체 공지" : "공지"}</span>
          <span className="who"><b>{who.get(n.sub)?.nick ?? "운영진"}</b></span>
          <time className="num" dateTime={n.at}>{kstYmdHm(n.at)}</time>
        </div>
      </header>
      <div className="prose bpost-body" dangerouslySetInnerHTML={{ __html: fillMedia(n.html) }} />
      <div className="bpost-react"><ShareButton title={n.title} /></div>
      <div className="bpost-bar">
        <Link className="btn quiet" href={back}>목록</Link>
        {staff && <NoticeTools sk={n.sk} title={n.title} body={n.body} back={back} startEditing={edit} />}
      </div>
      {board && (
        <section className="bpost-list" aria-label={`${board.name} 글 목록`}>
          <BoardList boardId={board.id} posts={list} notices={notices} who={lwho} hidden={lhidden} now={now} page={1} pages={Math.max(1, Math.ceil((board.count ?? 0) / PER_PAGE))}
            link={(p) => `/board/${board.id}${p > 1 ? `?page=${p}` : ""}`} currentNotice={n.sk} />
        </section>
      )}
    </article>
  );
}
