import { otpState } from "@/lib/auth/users";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Comments } from "@/components/Comments";
import { Icon } from "@/components/Icon";
import { NavCurrent } from "@/components/chrome";
import { LikeButton, PostActions } from "@/components/board/PostActions";
import { currentUser } from "@/lib/auth/session";
import { GRADE_NAME, OTP_REQUIRED } from "@/lib/auth/users";
import { addView, authors, bstatus, getBoard, getBoardPost, hasLiked, listBoardPosts, noticesFor, pageOf, PER_PAGE, type BPost } from "@/lib/boards";
import { BoardList } from "@/components/board/BoardList";
import { ShareButton } from "@/components/board/ShareButton";
import { SaveButton } from "@/components/SaveButton";
import { ReadTracker } from "@/components/ReadTracker";
import { isSaved } from "@/lib/saved";
import { adsLive, getAds, type AdsSettings } from "@/lib/ads";
import { AdSlot } from "@/components/Ads";
import { Reactions } from "@/components/Reactions";
import { PollBox } from "@/components/board/PollBox";
import { myVote, pollEnded } from "@/lib/polls";
import { getReactions } from "@/lib/reactions";
import { commentAnchor, listComments } from "@/lib/comments";
import { allows, boardRules, LEVEL_NAME } from "@/lib/access";
import { kstMdhm, kstYmdHm } from "@/lib/kst";
import { fillMedia } from "@/lib/media";

const nowMs = () => Date.now();

async function load(id: string, no: string) {
  const board = await getBoard(id);
  const p = board && /^\d+$/.test(no) ? await getBoardPost(board.id, Number(no)) : null;
  return board && p ? { board, p } : null;
}

export async function generateMetadata({ params }: PageProps<"/board/[id]/[no]">): Promise<Metadata> {
  const { id, no } = await params;
  const f = await load(id, no);
  return { title: f ? `${f.p.secret ? "비밀글" : f.p.title} · ${f.board.name}` : "글을 찾을 수 없어요", robots: f && (f.p.secret || boardRules(f.board).read !== "all") ? { index: false } : undefined };
}

export default async function BoardPostPage({ params, searchParams }: PageProps<"/board/[id]/[no]">) {
  const { id, no } = await params;
  const sp = await searchParams;
  const f = await load(id, no);
  if (!f) notFound();
  const { board, p } = f;
  const me = await currentUser().catch(() => null);
  const staff = !!me && OTP_REQUIRED(me.user.grade) && me.session.otpVerified;
  const mine = !!me && me.user.sub === p.sub;
  const who = await authors([p.sub]);
  const a = who.get(p.sub);
  const st = bstatus(p);
  const blind = !!a?.blinded && !mine && !staff;
  const canSeeSecret = mine || staff;
  const rules = boardRules(board);
  const gated = !allows(me?.user.grade, rules.read) && !mine; // 권한 탭에서 읽기를 막은 게시판
  const readable = st !== "scheduled" && st !== "gone" && !blind && !gated && (!p.secret || canSeeSecret);
  if (readable) await addView(board.id, p.no);
  const loginHref = me ? null : `/login?next=${encodeURIComponent(`/board/${board.id}/${p.no}`)}`;
  const comments = readable ? await listComments(`BPOST#${board.id}#${p.no}`) : [];
  const items = comments.map((c) => ({ sk: c.sk, nick: c.nick, gradeName: c.grade ? GRADE_NAME[c.grade] : null, admin: c.grade === "admin", at: kstMdhm(c.at), text: c.text, edited: c.edited, mine: !!me && c.sub === me.user.sub, canDelete: !!me && !c.deleted && (c.sub === me.user.sub || staff), parent: c.parent, deleted: c.deleted, anchor: commentAnchor(c.sk), ai: c.ai, bot: c.bot }));
  const liked = me && readable ? await hasLiked(board.id, p.no, me.user.sub) : false;
  let content: React.ReactNode;
  if (st === "scheduled") content = <div className="notice-box"><Icon name="lock" /><span>{kstMdhm(p.publishAt!)}에 공개되는 글이에요.{p.expireAt ? ` 공개된 뒤 ${kstMdhm(p.expireAt)}에 사라져요.` : ""} 제목은 미리 보이고, 내용은 공개 시각부터 보여요.</span></div>;
  else if (st === "gone") content = <div className="notice-box"><Icon name="lock" /><span>{kstMdhm(p.expireAt!)}에 사라진 글이에요. 제목만 남아 있어요.</span></div>;
  else if (gated) content = <div className="notice-box"><Icon name="lock" /><span>{LEVEL_NAME[rules.read]}만 읽을 수 있는 게시판이에요.{me ? "" : " 로그인하면 볼 수 있을 수도 있어요."}</span>{!me && loginHref && <Link className="btn" href={loginHref}>로그인</Link>}</div>;
  else if (blind) content = <div className="notice-box"><Icon name="lock" /><span>작성자가 기한 안에 보안 설정(OTP)을 마치지 않아 가려진 글이에요. 작성자가 설정을 마치면 다시 보여요.</span></div>;
  else if (p.secret && !canSeeSecret) content = <div className="notice-box"><Icon name="lock" /><span>비밀글이에요. 쓴 사람과 운영진만 볼 수 있어요.</span></div>;
  else content = (
    <>
      {st === "expiring" && <div className="notice-box"><Icon name="lock" /><span>{kstMdhm(p.expireAt!)}에 사라지는 글이에요. 그 뒤에는 제목만 남아요.</span></div>}
      <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: fillMedia(p.html) }} />
      {p.files && p.files.length > 0 && <div className="files">{p.files.map((x) => <div key={x.key}><span>{x.name}</span><span className="size num">{x.type} · {x.size}</span><a className="dl" href={`/${x.key}`} download>받기</a></div>)}</div>}
    </>
  );
  const title = blind ? "가려진 글" : p.secret && !canSeeSecret ? "비밀글이에요" : p.title;
  // 글 아래 목록: 이 글이 있는 쪽(목록에서 왔으면 그 쪽)
  const listPage = Math.max(1, Number(sp.page) || (await pageOf(board.id, p.no)));
  const [list, notices] = await Promise.all([listBoardPosts(board.id, listPage), noticesFor(board.id)]);
  const lwho = await authors([...list.map((x) => x.sub), ...notices.map((n) => n.sub)]);
  const lhidden = (x: BPost) => !!lwho.get(x.sub)?.blinded && !(me && (me.user.sub === x.sub || staff));
  const pages = Math.max(1, Math.ceil((board.count ?? 0) / PER_PAGE));
  const now = nowMs();
  return (
    <article className="bpost">
      <NavCurrent href={`/board/${board.id}`} />
      <header className="bpost-head">
        <Link className="bpost-board" href={`/board/${board.id}${listPage > 1 ? `?page=${listPage}` : ""}`}><Icon name="left" />{board.name}</Link>
        <h1>{title}</h1>
        <div className="bpost-meta">
          <span className="who"><b>{a?.nick ?? ""}</b>{a?.grade && a.grade !== "member" && <span className={`grade${a.grade === "admin" ? " admin" : ""}`}>{GRADE_NAME[a.grade]}</span>}</span>
          <time className="num" dateTime={p.at}>{kstYmdHm(p.at)}</time>
          {p.ai && <span className={`ai-badge ${p.ai}`} title={p.ai === "write" ? "절반 이상을 AI가 쓴 글이에요" : "AI 도움을 받아 쓴 글이에요"}>{p.ai === "write" ? "AI 작성" : "AI 도움"}</span>}
          <span className="stats num">
            <span>{p.no}번</span>
            {readable && <><span>조회 {p.views + 1}</span><span>추천 {p.likes}</span><span>댓글 {p.cmts ?? 0}</span></>}
          </span>
        </div>
      </header>
      <div className="prose bpost-body">{content}</div>
      {readable && p.poll && <PollBox board={board.id} no={p.no} poll={p.poll} votes={p.pollVotes ?? {}} voters={p.pollVoters ?? 0}
        mine={me ? await myVote(board.id, p.no, me.user.sub).catch(() => null) : null} canVote={!!me?.user.nick && allows(me.user.grade, rules.comment)}
        loginHref={me ? null : loginHref} endsLabel={p.poll.endsAt ? kstYmdHm(p.poll.endsAt) : null} ended={pollEnded(p.poll)} />}
      {readable && await (async () => { const a = await getAds().catch(() => ({} as AdsSettings)); return adsLive(a) && a.slots?.board ? <AdSlot client={a.client!} slot={a.slots.board} /> : null; })()}
      {readable && <ReadTracker minSec={Math.min(60, Math.max(8, Math.round(p.body.length / 500) * 15))} />}
      {readable && (<>
        <div className="bpost-reacts"><Reactions target={{ type: "bpost", board: board.id, no: p.no }} {...(await getReactions(`BPOST#${board.id}#${p.no}`, me?.user.sub).catch(() => ({ counts: {}, mine: null })))} loggedIn={!!me?.user.nick} loginHref={loginHref ?? "/login"} /></div>
        <div className="bpost-react">
          <LikeButton board={board.id} no={p.no} likes={p.likes} liked={liked} canLike={!!me && !mine} loginHref={loginHref} />
          {!p.secret && <SaveButton itemKey={`bpost:${board.id}:${p.no}`} saved={me ? await isSaved(me.user.sub, `bpost:${board.id}:${p.no}`).catch(() => false) : false} loggedIn={!!me} loginHref={loginHref ?? "/login"} />}
          <ShareButton title={`${p.title} · ${board.name}`} />
        </div>
      </>)}
      <div className="bpost-bar">
        <Link className="btn quiet" href={`/board/${board.id}${listPage > 1 ? `?page=${listPage}` : ""}`}>목록</Link>
        <PostActions board={board.id} no={p.no} canEdit={(mine || staff) && st !== "gone"} canReport={!!me && !mine} loginHref={loginHref} />
        <Link className="btn solid" href={`/board/${board.id}/write`}><Icon name="pen" />글쓰기</Link>
      </div>
      {readable && <Comments target={{ type: "bpost", board: board.id, no: p.no }} items={items} me={me?.user.nick ?? null} otpOverdue={!!me && otpState(me.user) === "overdue"} loginHref={loginHref ?? "/login"} startOpen ai={!!me && !p.secret && allows(me.user.grade, rules.comment) && allows(me.user.grade, rules.aiComment)} blocked={me && !allows(me.user.grade, rules.comment) ? `이 게시판은 ${LEVEL_NAME[rules.comment]}만 댓글을 쓸 수 있어요.` : undefined}
        qna={board.qna ? { solved: p.solved ?? null, canAccept: !!me && (me.user.sub === p.sub || staff), asker: a?.nick ?? "" } : undefined} />}
      <section className="bpost-list" aria-label={`${board.name} 글 목록`}>
        <BoardList boardId={board.id} posts={list} notices={notices} who={lwho} hidden={lhidden} now={now} page={listPage} pages={pages} view={board.view}
          link={(n) => `/board/${board.id}/${p.no}${n > 1 ? `?page=${n}` : "?page=1"}`} currentNo={p.no} />
      </section>
    </article>
  );
}
