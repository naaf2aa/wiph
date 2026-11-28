import { otpState } from "@/lib/auth/users";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Comments } from "@/components/Comments";
import { Icon } from "@/components/Icon";
import { NavCurrent } from "@/components/chrome";
import { LikeButton, PostActions } from "@/components/board/PostActions";
import { currentUser } from "@/lib/auth/session";
import { OTP_REQUIRED } from "@/lib/auth/users";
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
import { allows, boardRules } from "@/lib/access";
import { fillMedia } from "@/lib/media";
import { fmtMdhm, fmtYmdHm } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

const nowMs = () => Date.now();

async function load(id: string, no: string) {
  const board = await getBoard(id);
  const p = board && /^\d+$/.test(no) ? await getBoardPost(board.id, Number(no)) : null;
  return board && p ? { board, p } : null;
}

export async function generateMetadata({ params }: PageProps<"/board/[id]/[no]">): Promise<Metadata> {
  const t = await getT("public");
  const { id, no } = await params;
  const f = await load(id, no);
  return { title: f ? `${f.p.secret ? t("boardList.privatePost") : f.p.title} · ${f.board.name}` : t("boardIdNo.postNotFound"), robots: f && (f.p.secret || boardRules(f.board).read !== "all") ? { index: false } : undefined };
}

export default async function BoardPostPage({ params, searchParams }: PageProps<"/board/[id]/[no]">) {
  const t = await getT("public");
  const tp = await getT("public");
  const z = await getZone();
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
  const items = comments.map((c) => ({ sk: c.sk, nick: c.nick, gradeName: c.grade ? tp(`grade.${c.grade}`) : null, admin: c.grade === "admin", at: fmtMdhm(c.at, z), text: c.text, edited: c.edited, mine: !!me && c.sub === me.user.sub, canDelete: !!me && !c.deleted && (c.sub === me.user.sub || staff), parent: c.parent, deleted: c.deleted, anchor: commentAnchor(c.sk), ai: c.ai, bot: c.bot }));
  const liked = me && readable ? await hasLiked(board.id, p.no, me.user.sub) : false;
  let content: React.ReactNode;
  if (st === "scheduled") content = <div className="notice-box"><Icon name="lock" /><span>{t("boardIdNo.scheduled", { at: fmtMdhm(p.publishAt!, z) })}{p.expireAt ? t("boardIdNo.itDisappearsAtAfter", { fmtMdhm: fmtMdhm(p.expireAt, z) }) : ""} {t("boardIdNo.theTitleIsVisible")}</span></div>;
  else if (st === "gone") content = <div className="notice-box"><Icon name="lock" /><span>{t("boardIdNo.thisPostDisappearedAt", { fmtMdhm: fmtMdhm(p.expireAt!, z) })}</span></div>;
  else if (gated) content = <div className="notice-box"><Icon name="lock" /><span>{t("boardIdNo.gated", { level: t(`level.${rules.read}`) })}{me ? "" : t("boardIdNo.loggingInMayLet")}</span>{!me && loginHref && <Link className="btn" href={loginHref}>{t("shell.login")}</Link>}</div>;
  else if (blind) content = <div className="notice-box"><Icon name="lock" /><span>{t("boardIdNo.hiddenBecauseTheAuthor")}</span></div>;
  else if (p.secret && !canSeeSecret) content = <div className="notice-box"><Icon name="lock" /><span>{t("boardIdNo.thisIsAPrivate")}</span></div>;
  else content = (
    <>
      {st === "expiring" && <div className="notice-box"><Icon name="lock" /><span>{t("boardIdNo.thisPostDisappearsAt", { fmtMdhm: fmtMdhm(p.expireAt!, z) })}</span></div>}
      <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: fillMedia(p.html) }} />
      {p.files && p.files.length > 0 && <div className="files">{p.files.map((x) => <div key={x.key}><span>{x.name}</span><span className="size num">{x.type} · {x.size}</span><a className="dl" href={`/${x.key}`} download>{t("boardIdNo.download")}</a></div>)}</div>}
    </>
  );
  const title = blind ? t("boardList.hiddenPost") : p.secret && !canSeeSecret ? t("boardIdNo.thisIsAPrivate2") : p.title;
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
          <span className="who"><b>{a?.nick ?? ""}</b>{a?.grade && a.grade !== "member" && <span className={`grade${a.grade === "admin" ? " admin" : ""}`}>{tp(`grade.${a.grade}`)}</span>}</span>
          <time className="num" dateTime={p.at}>{fmtYmdHm(p.at, z)}</time>
          {p.ai && <span className={`ai-badge ${p.ai}`} title={p.ai === "write" ? t("boardIdNo.moreThanHalfOf") : t("boardIdNo.writtenWithAiHelp")}>{p.ai === "write" ? t("aiBadge.write") : t("aiBadge.help")}</span>}
          <span className="stats num">
            <span>{t("boardIdNo.text", { no: p.no })}</span>
            {readable && <><span>{t("boardIdNo.views", { v: p.views + 1 })}</span><span>{t("boardIdNo.likes", { likes: p.likes })}</span><span>{t("boardIdNo.comments", { v: p.cmts ?? 0 })}</span></>}
          </span>
        </div>
      </header>
      <div className="prose bpost-body">{content}</div>
      {readable && p.poll && <PollBox board={board.id} no={p.no} poll={p.poll} votes={p.pollVotes ?? {}} voters={p.pollVoters ?? 0}
        mine={me ? await myVote(board.id, p.no, me.user.sub).catch(() => null) : null} canVote={!!me?.user.nick && allows(me.user.grade, rules.comment)}
        loginHref={me ? null : loginHref} endsLabel={p.poll.endsAt ? fmtYmdHm(p.poll.endsAt, z) : null} ended={pollEnded(p.poll)} />}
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
        <Link className="btn quiet" href={`/board/${board.id}${listPage > 1 ? `?page=${listPage}` : ""}`}>{t("boardIdNo.list")}</Link>
        <PostActions board={board.id} no={p.no} canEdit={(mine || staff) && st !== "gone"} canReport={!!me && !mine} loginHref={loginHref} />
        <Link className="btn solid" href={`/board/${board.id}/write`}><Icon name="pen" />{t("boardIdNo.write")}</Link>
      </div>
      {readable && <Comments target={{ type: "bpost", board: board.id, no: p.no }} items={items} me={me?.user.nick ?? null} otpOverdue={!!me && otpState(me.user) === "overdue"} loginHref={loginHref ?? "/login"} startOpen ai={!!me && !p.secret && allows(me.user.grade, rules.comment) && allows(me.user.grade, rules.aiComment)} blocked={me && !allows(me.user.grade, rules.comment) ? t("boardIdNo.onThisBoardOnly", { v: t(`level.${rules.comment}`) }) : undefined}
        qna={board.qna ? { solved: p.solved ?? null, canAccept: !!me && (me.user.sub === p.sub || staff), asker: a?.nick ?? "" } : undefined} />}
      <section className="bpost-list" aria-label={t("boardIdNo.posts", { name: board.name })}>
        <BoardList z={z} boardId={board.id} posts={list} notices={notices} who={lwho} hidden={lhidden} now={now} page={listPage} pages={pages} view={board.view}
          link={(n) => `/board/${board.id}/${p.no}${n > 1 ? `?page=${n}` : "?page=1"}`} currentNo={p.no} />
      </section>
    </article>
  );
}
