import { Fragment } from "react";
import Link from "next/link";
import { getCategories, getPosts, isArchived } from "@/lib/db";
import { photoSrc } from "@/lib/media";
import { Icon } from "./Icon";
import { PostList } from "./PostList";
import { getSite } from "@/lib/brand";
import { renderPage } from "@/skins/template/Shell";
import { site as cfg } from "@/site";
import { getBoards, homeNotices } from "@/lib/boards";
import { postPhotos, readMinutes, thumbOf } from "@/lib/post-meta";
import { enabledProviders } from "@/lib/auth/providers";
import { fmtLong, fmtYmd } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

/* 최신 글과 카테고리 목록이 같이 쓰는 화면 */
export async function ListPage({ category, home }: { category: string; home?: boolean }) {
  const t = await getT("public");
  const z = await getZone();
  const isHome = home ?? category === "latest"; // 첫 화면(공지·소개·첫 화면 템플릿). /latest는 같은 글 목록을 목록 화면으로
  const [cats, sv] = await Promise.all([getCategories(), getSite()]);
  const SKIN = sv.skin, site = sv;
  const posts = await getPosts(category, cats);
  const cat = cats.find((c) => c.id === category);
  const parent = cat?.parent ? cats.find((c) => c.id === cat.parent) : undefined;
  const archived = category !== "latest" && isArchived(cats, category);
  const title = category === "latest" ? t("nav.latest") : cat?.name ?? "";
  const defaultMode = category === "latest" ? (SKIN === "default" ? "list" : "gallery") : cat?.view ?? parent?.view ?? "list";
  const items = posts.map((p) => {
    const photos = SKIN === "default" ? postPhotos(p) : [];
    return {
      slug: p.slug, title: p.title, excerpt: p.excerpt, date: fmtYmd(p.publishedAt, z),
      cat: cats.find((c) => c.id === p.category)?.name ?? "", src: p.cover ? photoSrc(p.cover) : "", w: p.cover?.w ?? 3, h: p.cover?.h ?? 2,
      catId: p.category, dateLong: fmtLong(p.publishedAt, z), iso: p.publishedAt, minutes: SKIN === "default" ? readMinutes(p.body) : 0,
      photoCount: photos.length, photos: photos.slice(0, 3).map(thumbOf),
    };
  });
  // 최신 글: 맨 위 고정 공지와 글처럼 섞이는 공지
  const hn = isHome ? await homeNotices().catch(() => ({ pinned: null, feed: [] })) : { pinned: null, feed: [] };
  if (hn.feed.length) {
    const plain = (md: string) => md.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/[#*_`>\[\]()]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
    items.push(...hn.feed.map((n) => ({
      slug: n.sk, href: `/notice/${encodeURIComponent(n.sk)}`, notice: true, title: n.title, excerpt: plain(n.body), date: fmtYmd(n.at, z),
      cat: "", src: "", w: 3, h: 2, catId: "", dateLong: fmtLong(n.at, z), iso: n.at, minutes: 0, photoCount: 0, photos: [],
    })));
    items.sort((a, b) => b.iso.localeCompare(a.iso));
  }
  const pin = hn.pinned ? <Link className="home-notice" href={`/notice/${encodeURIComponent(hn.pinned.sk)}`}><b>{t("boardList.notice")}</b><span>{hn.pinned.title}</span></Link> : null;
  // 템플릿 스킨에 첫 화면(home)·목록(list) 템플릿이 있으면 그것으로 그린다
  const tpl = await renderPage(isHome ? "home" : "list", {
    page: { kind: isHome ? "home" : "category", title, description: isHome ? site.description : cat?.ex ?? "", count: posts.length, archived,
      category: cat ? { name: cat.name, url: `/category/${cat.id}`, parent: parent ? { name: parent.name, url: `/category/${parent.id}` } : null } : null },
    posts: posts.map((p) => ({
      title: p.title, url: `/posts/${p.slug}`, excerpt: p.excerpt, date: fmtYmd(p.publishedAt, z), date_long: fmtLong(p.publishedAt, z), iso: p.publishedAt,
      category: cats.find((c) => c.id === p.category)?.name ?? "", category_url: `/category/${p.category}`, minutes: readMinutes(p.body),
      cover: p.cover ? { src: photoSrc(p.cover), width: p.cover.w, height: p.cover.h } : null, photo_count: postPhotos(p).length, series: p.series ?? null, series_no: p.seriesNo ?? null,
    })),
    notices: { pinned: hn.pinned ? { title: hn.pinned.title, url: `/notice/${encodeURIComponent(hn.pinned.sk)}` } : null, feed: hn.feed.map((n) => ({ title: n.title, url: `/notice/${encodeURIComponent(n.sk)}`, date: fmtYmd(n.at, z) })) },
    categories: cats.filter((c) => !c.parent && !isArchived(cats, c.id)).sort((a, b) => a.order - b.order).map((c) => ({ name: c.name, url: `/category/${c.id}` })),
  }, { home_notice: pin });
  if (tpl) return tpl;
  if (SKIN === "default" && isHome) {
    return (
      <div className="ds-home">
        <div>
          <PostList storeKey={category} defaultMode={defaultMode} items={items}
            head={<>{pin}<div className="ds-intro"><h1>{site.description}</h1><p>{t("listPage.post", { n: posts.length })}</p></div></>} />
        </div>
        <HomeSide />
      </div>
    );
  }
  return (
    <>
      {archived && (
        <div className="banner"><Icon name="box" /><span>{t("listPage.thisCategoryIsArchived", { v: cat?.archivedAt ?? parent?.archivedAt })}</span></div>
      )}
      <PostList
        storeKey={category}
        defaultMode={defaultMode}
        items={items}
        head={<div>{pin}<h1>{title}</h1><p>{t("listPage.posts", { v: SKIN === "default" && cat?.ex ? `${cat.ex} · ` : "", v2: parent ? `${parent.name} · ` : "", n: posts.length })}</p>{isHome && <About />}</div>}
      />
    </>
  );
}

/* 첫 화면 소개. 로그인 서비스(Google OAuth 브랜드 인증 등)의 홈페이지 요건(앱 이름, 하는 일, 사용자 데이터를 받는 목적)을 겸한다. */
export async function About() {
  const t = await getT("public");
  const tp = await getT("public");
  const site = await getSite();
  const names = (await enabledProviders()).map((p) => tp(`provider.${p}`)).join("·");
  return (
    <p className="site-about">
      {site.about} {names ? t("listPage.joinWith", { names }) : t("listPage.join")} {names ? t("listPage.fromLoginServicesWe") : t("listPage.weDontStorePasswords")}{" "}
      <Link href="/privacy">{t("shell.privacy")}</Link>{cfg.footerLinks.map((l) => <Fragment key={l.href}> · <Link href={l.href}>{l.label}</Link></Fragment>)}
    </p>
  );
}

/* 기본 스킨 첫 화면 오른쪽: 카테고리, 게시판, 사이트 소개(로그인 서비스 요건 문구 포함) */
async function HomeSide() {
  const t = await getT("public");
  const [cats, boards, site] = await Promise.all([getCategories(), getBoards(), getSite()]);
  const tops = cats.filter((c) => !c.parent && !isArchived(cats, c.id)).sort((a, b) => a.order - b.order);
  const counts = await Promise.all(tops.map((c) => getPosts(c.id, cats).then((l) => l.length)));
  const bs = boards.filter((b) => b.menu).sort((a, b) => a.order - b.order);
  return (
    <aside className="ds-side" aria-label={t("listPage.explore")}>
      {tops.length > 0 && (
        <div>
          <h2>{t("listPage.categories")}</h2>
          <ul>{tops.map((c, i) => <li key={c.id}><Link href={`/category/${c.id}`}>{c.name}</Link><span className="num">{counts[i]}</span></li>)}</ul>
        </div>
      )}
      {bs.length > 0 && (
        <div>
          <h2>{t("nav.boards")}</h2>
          <ul>{bs.map((b) => <li key={b.id}><Link href={`/board/${b.id}`}>{b.name}</Link>{b.count != null && <span className="num">{b.count}</span>}</li>)}</ul>
        </div>
      )}
      <div className="ds-about">
        <h2>{site.name}</h2>
        <About />
        <div className="ds-chips"><Link href="/rss">RSS</Link><Link href="/search">{t("shell.search")}</Link></div>
      </div>
    </aside>
  );
}
