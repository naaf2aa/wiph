import { BackLink } from "@/components/BackLink";
import { otpState } from "@/lib/auth/users";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Comments } from "@/components/Comments";
import { currentUser } from "@/lib/auth/session";

import { commentAnchor, listComments } from "@/lib/comments";
import { allows, catRules } from "@/lib/access";
import { getSettings } from "@/lib/settings";
import { Icon } from "@/components/Icon";
import { NavCurrent } from "@/components/chrome";
import { getCategories, getPost, getPosts, isArchived } from "@/lib/db";
import { renderMarkdown } from "@/lib/markdown";
import { fillMedia, photoSrc } from "@/lib/media";
import { RSS_TYPES, site, SITE_URL } from "@/site";
import { getSite } from "@/lib/brand";
import { seriesOf } from "@/lib/series";
import { renderPage } from "@/skins/template/Shell";
import { ShareButton } from "@/components/board/ShareButton";
import { SaveButton } from "@/components/SaveButton";
import { ReadTracker } from "@/components/ReadTracker";
import { isSaved } from "@/lib/saved";
import { adsLive, getAds, type AdsSettings } from "@/lib/ads";
import { AdSlot } from "@/components/Ads";
import { FollowBox } from "@/components/Follow";
import { Reactions } from "@/components/Reactions";
import { getReactions } from "@/lib/reactions";
import { getMailSettings } from "@/lib/mail";
import { readMinutes } from "@/lib/post-meta";
import { fmtLong, fmtYmd, fmtYmdHm } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";

const SITE = SITE_URL;
// 요약이 비어 있는 글(사진만 있는 글 등)도 검색 결과에 설명이 나오게 한다.
const describe = (p: { title: string; excerpt: string; seoDescription?: string }, name: string, cat?: string) => p.seoDescription || p.excerpt || `${cat ? `${cat} · ` : ""}${p.title} — ${name}`;

export async function generateMetadata({ params }: PageProps<"/posts/[slug]">): Promise<Metadata> {
  const t = await getT("public");
  const { slug } = await params;
  const [p, cats, sv] = await Promise.all([getPost(slug), getCategories(), getSite()]);
  if (!p) return { title: t("boardIdNo.postNotFound") };
  const og = `/og/posts/${p.slug}?v=${encodeURIComponent(p.updatedAt)}`;
  const gated = catRules(p.category, cats).read !== "all"; // 회원 전용 글은 검색에 내보내지 않고 요약도 싣지 않는다
  const description = gated ? t("postsSlug.membersOnlyPost", { name: sv.name }) : describe(p, sv.name, cats.find((c) => c.id === p.category)?.name);
  const title = p.seoTitle || p.title;
  return {
    title, description,
    alternates: { canonical: p.source?.canonical ? p.source.url : `/posts/${p.slug}`, types: RSS_TYPES },
    ...(p.noindex || gated ? { robots: { index: false, follow: true } } : {}),
    openGraph: { title, description, type: "article", url: `/posts/${p.slug}`, siteName: sv.name, locale: site.locale, publishedTime: p.publishedAt, modifiedTime: p.updatedAt, images: [{ url: og, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description, images: [og] },
  };
}

export default async function PostPage({ params, searchParams }: PageProps<"/posts/[slug]">) {
  const t = await getT("public");
  const tp = await getT("public");
  const z = await getZone();
  const { slug } = await params;
  const sp = (await searchParams) as { c?: string };
  const [post, cats, sv] = await Promise.all([getPost(slug), getCategories(), getSite()]);
  if (!post) notFound();
  const SKIN = sv.skin;
  const serial = post.series ? await seriesOf(post.series).catch(() => []) : [];
  const cat = cats.find((c) => c.id === post.category);
  const parent = cat?.parent ? cats.find((c) => c.id === cat.parent) : undefined;
  const same = (await getPosts(post.category, cats)).filter((p) => p.category === post.category);
  const i = same.findIndex((p) => p.slug === post.slug);
  const newer = i > 0 ? same[i - 1] : undefined;
  const older = i >= 0 ? same[i + 1] : undefined;
  const [me, settings] = await Promise.all([currentUser().catch(() => null), getSettings()]);
  const rules = catRules(post.category, cats, settings.blogAi);
  if (!allows(me?.user.grade, rules.read)) {
    const login = `/login?next=${encodeURIComponent(`/posts/${post.slug}`)}`;
    return (
      <article className="post">
        <NavCurrent href={`/category/${post.category}`} />
        <h1>{post.title}</h1>
        <div className="notice-box"><Icon name="lock" /><span>{t("postsSlug.gated", { level: t(`level.${rules.read}`) })}{me ? t("postsSlug.youCanSeeIt") : t("postsSlug.pleaseLogIn")}</span>{!me && <Link className="btn" href={login}>{t("shell.login")}</Link>}</div>
      </article>
    );
  }
  const html = fillMedia(post.html ?? (await renderMarkdown(post.body, post.photos)));
  const comments = await listComments(`POST#${post.slug}`);
  const saved = me ? await isSaved(me.user.sub, `post:${post.slug}`).catch(() => false) : false;
  const commentAi = !!me && allows(me.user.grade, rules.comment) && allows(me.user.grade, rules.aiComment);
  const staff = !!me && (me.user.grade === "admin" || me.user.grade === "staff") && !!(me.user.otp || me.user.passkey) && me.session.otpVerified;
  const items = comments.map((c) => ({
    sk: c.sk, nick: c.nick, gradeName: c.grade ? tp(`grade.${c.grade}`) : null, admin: c.grade === "admin", at: fmtYmdHm(c.at, z), text: c.text, edited: c.edited,
    mine: !!me && c.sub === me.user.sub, canDelete: !!me && !c.deleted && (c.sub === me.user.sub || staff), parent: c.parent, deleted: c.deleted, anchor: commentAnchor(c.sk), ai: c.ai, bot: c.bot,
  }));
  const [firstPara, ...restParas] = html.split(/(?=<figure>)/);
  // 광고: 글 중간(문단이 8개 넘는 긴 글만, 가운데 문단 뒤)과 글 아래
  const ads = await getAds().catch(() => ({} as AdsSettings));
  const live = adsLive(ads) ? ads.client! : null;
  const rest = restParas.join("");
  const ends = [...rest.matchAll(/<\/p>/g)].map((m) => m.index! + 4);
  const cut = live && ads.slots?.mid && ends.length >= 8 ? ends[Math.floor(ends.length / 2)] : -1;

  // 구글 검색 결과용 구조화 데이터(BlogPosting). 실행되지 않는 데이터 블록이라 CSP 영향이 없다.
  const ld = {
    "@context": "https://schema.org", "@type": "BlogPosting", inLanguage: "ko",
    headline: post.title, description: describe(post, sv.name, cat?.name), url: `${SITE}/posts/${post.slug}`,
    datePublished: post.publishedAt, dateModified: post.updatedAt,
    image: [`${SITE}/og/posts/${post.slug}?v=${encodeURIComponent(post.updatedAt)}`],
    author: { "@type": "Person", name: sv.operator, url: SITE }, publisher: { "@type": "Organization", name: sv.name, url: SITE },
  };
  const prose = (
      <div className="prose">
        <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: firstPara }} />
        {post.youtube && (
          <a className="yt" href={post.youtube.url} target="_blank" rel="noopener">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoSrc(post.youtube.thumb)} alt="" width={post.youtube.thumb.w} height={post.youtube.thumb.h} />
            <div><b>{post.youtube.title}</b><span><Icon name="play" />YouTube · {post.youtube.length}</span></div>
          </a>
        )}
        {rest && (cut > 0 ? <>
          <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: rest.slice(0, cut) }} />
          <AdSlot client={live!} slot={ads.slots!.mid!} />
          <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: rest.slice(cut) }} />
        </> : <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: rest }} />)}
        {post.files && post.files.length > 0 && (
          <>
            <h2>{t("postsSlug.attachments")}</h2>
            <div className="files">
              {post.files.map((f) => (
                <div key={f.key ?? f.name}><span>{f.name}</span><span className="size num">{f.type} · {f.size}</span>{f.key ? <a className="dl" href={`/${f.key}`} download>{t("boardIdNo.download")}</a> : <span className="hint">{t("postsSlug.comingSoon")}</span>}</div>
              ))}
            </div>
          </>
        )}
      </div>
  );
  const serialBox = serial.length > 1 && (() => {
        const i = serial.findIndex((x) => x.slug === post.slug), prev = serial[i - 1], next = serial[i + 1];
        return (
          <section className="serial-box" aria-label={t("postsSlug.series", { series: post.series })}>
            <h2><small>{t("postsSlug.series2")}</small>{post.series} <span className="hint num">{i + 1}/{serial.length}</span></h2>
            <ol>{serial.map((x) => <li key={x.slug} aria-current={x.slug === post.slug ? "page" : undefined}>{x.slug === post.slug ? <b>{t("postsSlug.part", { no: x.no, title: x.title })}</b> : <Link href={`/posts/${x.slug}`}>{t("postsSlug.part", { no: x.no, title: x.title })}</Link>}</li>)}</ol>
            <div className="serial-nav">
              {prev ? <Link href={`/posts/${prev.slug}`}><small>{t("postsSlug.previousPart")}</small>{prev.title}</Link> : <span />}
              {next ? <Link href={`/posts/${next.slug}`}><small>{t("postsSlug.nextPart")}</small>{next.title}</Link> : <span className="hint">{t("postsSlug.theNextPartIs")}</span>}
            </div>
          </section>
        );
      })();
  const reactions = <Reactions target={{ type: "post", slug: post.slug }} {...(await getReactions(`POST#${post.slug}`, me?.user.sub).catch(() => ({ counts: {}, mine: null })))} loggedIn={!!me?.user.nick} loginHref={`/login?next=${encodeURIComponent(`/posts/${post.slug}`)}`} />;
  const followBox = <FollowBox siteName={sv.name} mail={!!(await getMailSettings().catch(() => ({ on: false }))).on} member={!!me?.user.nick} />;
  const commentsBox = <Comments target={{ type: "post", slug: post.slug }} items={items} me={me?.user.nick ?? null} otpOverdue={!!me && otpState(me.user) === "overdue"} loginHref={`/login?next=${encodeURIComponent(`/posts/${post.slug}`)}`} startOpen={sp.c === "1"} ai={commentAi} blocked={me && !allows(me.user.grade, rules.comment) ? t("postsSlug.onThisPostOnly", { v: t(`level.${rules.comment}`) }) : undefined} />;
  const saveBtn = <SaveButton itemKey={`post:${post.slug}`} saved={saved} loggedIn={!!me} loginHref={`/login?next=${encodeURIComponent(`/posts/${post.slug}`)}`} />;
  // 템플릿 스킨에 글 화면(post.liquid)이 있으면 그것으로 그린다
  const tpl = await renderPage("post", {
    post: {
      title: post.title, url: `/posts/${post.slug}`, date: fmtYmd(post.publishedAt, z), date_long: fmtLong(post.publishedAt, z), iso: post.publishedAt, minutes: readMinutes(post.body),
      category: cat ? { name: cat.name, url: `/category/${cat.id}` } : null, parent: parent ? { name: parent.name, url: `/category/${parent.id}` } : null,
      cover: post.cover ? { src: photoSrc(post.cover), width: post.cover.w, height: post.cover.h } : null, excerpt: post.excerpt, author: sv.operator,
      series: serial.length > 1 ? { name: post.series, items: serial.map((x) => ({ title: x.title, url: `/posts/${x.slug}`, no: x.no, current: x.slug === post.slug })) } : null,
      older: older ? { title: older.title, url: `/posts/${older.slug}` } : null, newer: newer ? { title: newer.title, url: `/posts/${newer.slug}` } : null,
      comment_count: items.filter((x) => !x.deleted).length, archived: isArchived(cats, post.category),
    },
  }, { content: prose, comments: commentsBox, reactions, follow: followBox, save: saveBtn, share: <ShareButton title={post.title} />, series: serialBox, ad_end: live && ads.slots?.end ? <AdSlot client={live} slot={ads.slots.end} /> : null });
  if (tpl) return (
    <article className="post tskin-post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <NavCurrent href={`/category/${post.category}`} />
      <ReadTracker minSec={Math.min(60, Math.max(10, readMinutes(post.body) * 15))} />
      {tpl}
    </article>
  );
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <NavCurrent href={`/category/${post.category}`} />
      {SKIN !== "default" && <BackLink fallback={`/category/${post.category}`} label={t("boardIdNo.list")} />}
      <h1>{post.title}</h1>
      {SKIN === "default" ? (
        <div className="ds-byline">
          <span className="ds-byav" aria-hidden="true">{sv.operator[0]}</span>
          <div>
            <b>{sv.operator}</b>
            <span>
              <time className="num" dateTime={post.publishedAt}>{fmtLong(post.publishedAt, z)}</time>
              {cat && <> · {parent && <><Link href={`/category/${parent.id}`}>{parent.name}</Link> / </>}<Link href={`/category/${cat.id}`}>{cat.name}</Link></>}
              {t("postsSlug.minRead", { readMinutes: readMinutes(post.body) })}
              {isArchived(cats, post.category) && <> {t("postsSlug.archive")}</>}
            </span>
          </div>
          <ShareButton title={post.title} />
        </div>
      ) : (
      <div className="post-meta">
        <time className="num" dateTime={post.publishedAt}>{fmtYmd(post.publishedAt, z)}</time>
        <span aria-hidden="true">·</span>
        {parent && <><Link href={`/category/${parent.id}`}>{parent.name}</Link><span aria-hidden="true">/</span></>}
        {cat && <Link href={`/category/${cat.id}`}>{cat.name}</Link>}
        {isArchived(cats, post.category) && <span className="grade">{t("nav.archive")}</span>}
      </div>
      )}
      {prose}
      {post.source && <p className="post-source hint">{rich(t("postsSlug.thisPostWasFirst"), { a: <a href={post.source.url} rel="noopener" target="_blank">{post.source.name || new URL(post.source.url).hostname}</a> })}</p>}
      {serialBox}
      {live && ads.slots?.end && <AdSlot client={live} slot={ads.slots.end} />}
      <ReadTracker minSec={Math.min(60, Math.max(10, readMinutes(post.body) * 15))} />
      {reactions}
      <div className="post-save">
        <SaveButton itemKey={`post:${post.slug}`} saved={saved} loggedIn={!!me} loginHref={`/login?next=${encodeURIComponent(`/posts/${post.slug}`)}`} />
        {SKIN !== "default" && <ShareButton title={post.title} />}
      </div>
      {followBox}
      <nav className="series" aria-label={t("postsSlug.moreInThisCategory")}>
        {older ? <Link href={`/posts/${older.slug}`}><small>{t("postsSlug.previousPost")}</small><span>{older.title}</span></Link> : <span />}
        {newer ? <Link href={`/posts/${newer.slug}`}><small>{t("postsSlug.nextPost")}</small><span>{newer.title}</span></Link> : <span />}
      </nav>
      {commentsBox}
    </article>
  );
}
