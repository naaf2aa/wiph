"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { CurrentCtx, SubNav, type Me } from "@/components/chrome";
import { useChrome } from "@/components/useChrome";
import type { NavGroup } from "@/lib/nav";
import { setStored, useStored } from "@/lib/useStored";
import { PRODUCT_NAME, site } from "@/site";
import { useBrand } from "@/components/brand-context";
import { useT } from "@/i18n/client";

/* 기본 스킨: 위쪽 얇은 머리(이름·메뉴·검색·화면 모드·로그인), 가운데 본문, 아래 바닥글.
   운영자의 글과 사진이 주인공이라 머리는 한 줄로 낮게 두고, 메뉴는 묶음 이름만 보인다(하위 항목은 목록 위 칩). */

type ThemeMode = "auto" | "light" | "dark";
const NEXT_MODE: Record<ThemeMode, ThemeMode> = { auto: "light", light: "dark", dark: "auto" };
function applyTheme(mode: ThemeMode) {
  if (mode === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = mode;
}

const inGroup = (g: NavGroup, current: string) =>
  current === g.top.href || g.kids.some((k) => k.href === current) || (g.extraOn ?? []).includes(current);

/* 사이트 이름 글자. 로고 설정이 이미지면 이미지, 그 밖에는 글자(스킨 그림 로고는 사이트 전용 스킨에서만) */
function Wordmark() {
  const brand = useBrand();
  // eslint-disable-next-line @next/next/no-img-element
  if (brand.logo.type === "image") return <img className="ds-logo" src={brand.logo.src} width={brand.logo.width} height={brand.logo.height} alt="" aria-hidden="true" />;
  return <span aria-hidden="true">{brand.logo.type === "text" ? brand.logo.text : brand.name}</span>;
}

export function DefaultShell({ groups, me, banner, children }: { groups: NavGroup[]; me: Me; banner?: ReactNode; children: ReactNode }) {
  const brand = useBrand();
  const t = useT("public");
  const modeLabel = (m: ThemeMode) => t(`shell.mode.${m}`);
  const pathname = usePathname();
  const router = useRouter();
  const { nodes: chrome, lbOpen, closeLb } = useChrome(pathname);
  const [override, setOverride] = useState<string | null>(null);
  const current = override ?? pathname;
  const setCurrent = useCallback((h: string | null) => setOverride(h), []);

  const stored = useStored("themeMode", "auto");
  const mode: ThemeMode = stored === "light" || stored === "dark" ? stored : "auto";
  useEffect(() => { applyTheme(mode); }, [mode]);
  const cycleMode = () => { const m = NEXT_MODE[mode]; setStored("themeMode", m); applyTheme(m); };

  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState("");
  const searchBtn = useRef<HTMLButtonElement>(null);
  const closeSearch = () => { setSearching(false); setQ(""); searchBtn.current?.focus(); };
  const go = () => { const w = q.trim(); if (!w) return; router.push(`/search?q=${encodeURIComponent(w)}`); setSearching(false); setQ(""); };

  const [sheetOpen, setSheetOpen] = useState(false);
  const openBtn = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (sheetOpen) closeBtn.current?.focus(); }, [sheetOpen]);
  const closeSheet = () => { setSheetOpen(false); openBtn.current?.focus(); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (lbOpen) closeLb();
      else if (sheetOpen) closeSheet();
      else if (searching) closeSearch();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  // 메뉴가 열려 있는 동안 뒤 화면은 스크롤되지 않게
  useEffect(() => {
    if (!sheetOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [sheetOpen]);

  const loginHref = `/login?next=${encodeURIComponent(pathname)}`;
  const modeIcon = mode === "light" ? "sun" : mode === "dark" ? "moon" : "contrast";

  return (
    <CurrentCtx.Provider value={setCurrent}>
      <a className="skiplink" href="#view">{t("shell.skip")}</a>
      <header className="ds-head">
        <div className="ds-in">
          <Link className="ds-mark" href="/" aria-label={t("shell.home", { name: brand.name })}><Wordmark /></Link>
          {searching ? (
            <form className="ds-search" role="search" onSubmit={(e) => { e.preventDefault(); go(); }}>
              <Icon name="search" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("shell.searchPlaceholder")} aria-label={t("shell.searchLabel")} maxLength={40} autoFocus enterKeyHint="search" />
              <button type="button" className="ds-icon" aria-label={t("shell.searchClose")} onClick={closeSearch}><Icon name="x" /></button>
            </form>
          ) : (
            <nav className="ds-nav" aria-label={t("shell.mainNav")}>
              {groups.map((g) => {
                const on = inGroup(g, current);
                return <Link key={g.top.href} href={g.top.href} className={on ? "on" : undefined} aria-current={current === g.top.href ? "page" : undefined}>{g.top.label}</Link>;
              })}
            </nav>
          )}
          <div className="ds-tools">
            {!searching && <button type="button" className="ds-icon" ref={searchBtn} aria-label={t("shell.search")} title={t("shell.search")} onClick={() => setSearching(true)}><Icon name="search" /></button>}
            <button type="button" className="ds-icon ds-mode" aria-label={t("shell.modeSwitch", { now: modeLabel(mode), next: modeLabel(NEXT_MODE[mode]) })} title={t("shell.modeNow", { now: modeLabel(mode) })} onClick={cycleMode}><Icon name={modeIcon} /></button>
            {me ? (
              <>
                <Link href="/messages" className="ds-icon ds-bell" aria-label={me.dms > 0 ? t("shell.dmsUnread", { n: me.dms }) : t("shell.dms")} title={t("shell.dms")}>
                  <Icon name="mail" />{me.dms > 0 && <span className="ds-badge" aria-hidden="true">{me.dms >= 50 ? "50+" : me.dms}</span>}
                </Link>
                <Link href="/notifications" className="ds-icon ds-bell" aria-label={me.unread > 0 ? t("shell.notiUnread", { n: me.unread }) : t("shell.noti")} title={t("shell.noti")}>
                  <Icon name="bell" />{me.unread > 0 && <span className="ds-badge" aria-hidden="true">{me.unread >= 50 ? "50+" : me.unread}</span>}
                </Link>
                {me.admin && <Link href="/admin" className="ds-admin">{t("shell.admin")}</Link>}
                <Link href="/me" className="ds-av" aria-label={t("shell.me", { nick: me.nick })} title={`${me.nick} · ${me.gradeName}`}>{me.nick[0]}</Link>
              </>
            ) : (
              <Link href={loginHref} className="ds-login">{t("shell.login")}</Link>
            )}
            <button type="button" className="ds-icon ds-menu" ref={openBtn} aria-expanded={sheetOpen} aria-controls="ds-sheet" aria-label={t("shell.menuOpen")} onClick={() => setSheetOpen(true)}><Icon name="menu" /></button>
          </div>
        </div>
      </header>

      <div className="ds-sheet" id="ds-sheet" role="dialog" aria-modal="true" aria-label={t("shell.menu")} hidden={!sheetOpen}
        onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setSheetOpen(false); }}>
        <div className="ds-sheet-top">
          <Link className="ds-mark" href="/" aria-label={t("shell.home", { name: brand.name })}><Wordmark /></Link>
          <button type="button" className="ds-icon" ref={closeBtn} aria-label={t("shell.menuClose")} onClick={closeSheet}><Icon name="x" /></button>
        </div>
        <nav className="ds-sheet-nav" aria-label={t("shell.allNav")}>
          {groups.map((g) => (
            <div key={g.top.href}>
              <Link href={g.top.href} aria-current={current === g.top.href ? "page" : undefined}>{g.top.label}</Link>
              {g.kids.length > 0 && (
                <ul>{g.kids.map((k) => <li key={k.href}><Link href={k.href} aria-current={current === k.href ? "page" : undefined}>{k.label}</Link></li>)}</ul>
              )}
            </div>
          ))}
        </nav>
        <div className="ds-sheet-foot">
          {me ? <Link href="/me">{me.nick} · {me.gradeName}</Link> : <Link href={loginHref}>{t("shell.login")}</Link>}
          {me?.admin && <Link href="/admin">{t("shell.admin")}</Link>}
          <Link href="/rss">RSS</Link>
        </div>
      </div>

      <main className="ds-main">
        <div className="ds-inner" id="view" tabIndex={-1}>
          <SubNav groups={groups} current={current} />
          {banner}
          {children}
        </div>
      </main>

      <footer className="ds-foot">
        <div className="ds-in">
          <span>© {brand.since} {brand.operator}</span>
          <Link href="/privacy">{t("shell.privacy")}</Link>
          {site.footerLinks.map((l) => <Fragment key={l.href}><Link href={l.href}>{l.label}</Link></Fragment>)}
          <Link href="/rss">RSS</Link>
          <span className="ds-made">{PRODUCT_NAME}</span>
        </div>
      </footer>

      {chrome}
    </CurrentCtx.Provider>
  );
}
