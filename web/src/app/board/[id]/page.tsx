import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { BoardList } from "@/components/board/BoardList";
import { NavCurrent } from "@/components/chrome";
import { currentUser } from "@/lib/auth/session";
import { GRADE_NAME, OTP_REQUIRED } from "@/lib/auth/users";
import { authors, getBoard, listBoardPosts, noticesFor, PER_PAGE, searchBoardPosts, type BPost } from "@/lib/boards";

export async function generateMetadata({ params }: PageProps<"/board/[id]">): Promise<Metadata> {
  const b = await getBoard((await params).id);
  return { title: b?.name ?? "게시판", alternates: b ? { types: { "application/rss+xml": `/board/${b.id}/rss.xml` } } : undefined };
}

const nowMs = () => Date.now();

export default async function BoardPage({ params, searchParams }: PageProps<"/board/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const board = await getBoard(id);
  if (!board) notFound();
  const page = Math.max(1, Number(sp.page) || 1);
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 40) : "";
  const field = sp.field === "who" ? "who" : "title";
  const [me, notices] = await Promise.all([currentUser().catch(() => null), noticesFor(board.id)]);
  const staff = !!me && OTP_REQUIRED(me.user.grade) && me.session.otpVerified;
  let posts: BPost[];
  let who = new Map<string, { nick: string; blinded: boolean }>();
  if (q && field === "who") {
    const recent = await searchBoardPosts(board.id, "", "title", () => "");
    who = await authors(recent.map((p) => p.sub));
    posts = recent.filter((p) => (who.get(p.sub)?.nick ?? "").toLowerCase().includes(q.toLowerCase()));
  } else {
    posts = q ? await searchBoardPosts(board.id, q, "title", () => "") : await listBoardPosts(board.id, page);
    who = await authors([...posts.map((p) => p.sub), ...notices.map((n) => n.sub)]);
  }
  if (!who.size && notices.length) who = await authors(notices.map((n) => n.sub));
  const pages = Math.max(1, Math.ceil((board.count ?? 0) / PER_PAGE));
  const now = nowMs();
  const hidden = (p: BPost) => !!who.get(p.sub)?.blinded && !(me && (me.user.sub === p.sub || staff));
  const link = (n: number) => `/board/${board.id}${n > 1 ? `?page=${n}` : ""}`;
  return (
    <>
      <NavCurrent href={`/board/${board.id}`} />
      <div className="list-head">
        <div><h1>{board.name}</h1><p>{board.desc} 글쓰기는 {GRADE_NAME[board.write]} 이상.</p></div>
        <div className="head-tools">
          <Link className="tool-link" href={`/board/${board.id}/rss.xml`}><Icon name="rss" />RSS</Link>
          <Link className="btn solid" href={`/board/${board.id}/write`}><Icon name="pen" />글쓰기</Link>
        </div>
      </div>
      <BoardList boardId={board.id} posts={posts} notices={notices} who={who} hidden={hidden} now={now} page={page} pages={q ? 1 : pages} link={link} view={board.view}
        caption={`공지는 모든 페이지 맨 위에 최대 5개까지 고정돼요. 한 페이지에 글 ${PER_PAGE}개씩 보여요.`} />
      {!posts.length && (
        <div className="empty">
          <span>{q ? `"${q}"에 맞는 글이 없어요. 다른 낱말로 찾아보세요.` : "아직 글이 없어요. 첫 글을 써 보세요."}</span>
          {q ? <Link className="btn quiet" href={`/board/${board.id}`}>검색 지우기</Link> : <Link className="btn" href={`/board/${board.id}/write`}><Icon name="pen" />글쓰기</Link>}
        </div>
      )}
      <form className="board-search" role="search" action={`/board/${board.id}`}>
        <select name="field" defaultValue={field} aria-label="검색 범위"><option value="title">제목</option><option value="who">글쓴이</option></select>
        <input type="search" name="q" defaultValue={q} placeholder={`${board.name}에서 찾기`} aria-label="검색어" />
        <button type="submit" className="btn"><Icon name="search" />찾기</button>
      </form>
    </>
  );
}
