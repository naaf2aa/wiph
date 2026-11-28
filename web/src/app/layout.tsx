import type { Metadata, Viewport } from "next";
import { JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import { unreadCount } from "@/lib/notify";
import { unreadDms } from "@/lib/messages";
import { headers } from "next/headers";
import { isSiteSkin, siteSkin, SkinShell } from "@/skins";
import { currentUser } from "@/lib/auth/session";
import { daysLeft, otpState } from "@/lib/auth/users";
import { getBoards } from "@/lib/boards";
import { getCategories, getMenu, getPages, getPosts } from "@/lib/db";
import { buildNav } from "@/lib/nav";
import { getSettings } from "@/lib/settings";
import { THEME_SCRIPT, THEME_SCRIPT_SYSTEM } from "@/lib/sun";
import "./pretendard.css";
// 순서: 사이트 전용 스킨(없으면 빈 파일. 공통보다 먼저 두고 색은 :root[data-skin=…]로 덮는다) → 공통 → 기본 스킨(공통을 덮어씀)
import "@/skins/site/skin.css";
import "./globals.css";
import "@/skins/default/skin.css";
import { adsLive, getAds, type AdsSettings } from "@/lib/ads";
import { AdsLoader } from "@/components/Ads";
import { RSS_TYPES, SITE_URL } from "@/site";
import { getSite } from "@/lib/brand";
import { ensureMigrated } from "@/lib/migrations";
import { getHome } from "@/lib/home";
import { BrandProvider } from "@/components/brand-context";
import { DmPopup } from "@/components/DmPopup";
import { ShellGuard } from "@/skins/template/ShellGuard";
import { getSeo, type SeoSettings } from "@/lib/seo";
import { LANG_TAG, OG_LOCALE } from "@/i18n/core";
import { dictFor, getT } from "@/i18n/server";
import { I18nProvider } from "@/i18n/client";

// Pretendard 가변 폰트는 동적 서브셋(./pretendard.css, 92조각)으로 불러온다.
// 브라우저가 화면에 쓰인 글자가 든 조각만 받는다. 빌드하면 _next/static/media로 해시가 붙어 나간다.
// 코드 블록과 인트로 숫자용. 빌드할 때 받아 자체 호스팅한다.
const jetbrains = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-jetbrains", display: "swap" });

// 사이트 전체 meta: 관리 > SEO의 설명·기본 공유 이미지·검색엔진 소유 확인·전체 검색 막기를 반영한다
export async function generateMetadata(): Promise<Metadata> {
  const [seo, sv] = await Promise.all([getSeo().catch(() => ({} as SeoSettings)), getSite()]);
  const other: Record<string, string> = {};
  if (seo.naver) other["naver-site-verification"] = seo.naver;
  if (seo.bing) other["msvalidate.01"] = seo.bing;
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: sv.name, template: `%s · ${sv.name}` },
    description: seo.description || sv.description,
    // 관리 > 사이트에서 올린 파비콘이 있으면 그것을, 없으면 /icon.svg(사이트 스킨 아이콘 또는 사이트 이름 첫 글자)
    icons: sv.favicon ? { icon: [{ url: sv.favicon, type: "image/webp" }], apple: [{ url: sv.favicon }] } : { icon: [{ url: "/icon.svg", type: "image/svg+xml" }] },
    openGraph: { siteName: sv.name, locale: OG_LOCALE[sv.lang], type: "website", ...(seo.ogImage ? { images: [{ url: `/${seo.ogImage.key}/1280.webp`, width: 1280, height: Math.round((1280 * seo.ogImage.h) / Math.max(1, seo.ogImage.w)) }] } : {}) },
    alternates: { types: RSS_TYPES },
    ...(seo.google || Object.keys(other).length ? { verification: { ...(seo.google ? { google: seo.google } : {}), ...(Object.keys(other).length ? { other } : {}) } } : {}),
    ...(seo.noindex ? { robots: { index: false, follow: false } } : {}),
  };
}

// 강조색(라이트·다크): 관리 > 사이트, 없으면 site.config.json의 theme. 색 값만 받는다.
// 스킨 CSS(:root[data-skin=…])보다 앞서도록 선택자를 한 단계 세게 쓴다.
const COLOR = /^#[0-9a-fA-F]{3,8}$/;
const R = "html:root[data-skin]";
const themeCss = (accent?: string, dark?: string) => [
  accent && COLOR.test(accent) ? `${R}{--accent:${accent}}` : "",
  dark && COLOR.test(dark) ? `${R}[data-theme="dark"]{--accent:${dark};--hl:${dark}}@media (prefers-color-scheme:dark){${R}:not([data-theme="light"]){--accent:${dark};--hl:${dark}}}` : "",
].join("");

export async function generateViewport(): Promise<Viewport> {
  const skin = (await getSite()).skin;
  const tc = isSiteSkin(skin) ? siteSkin!.themeColor : { light: "#FFFFFF", dark: "#121315" };
  return {
    viewportFit: "cover",
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: tc.light },
      { media: "(prefers-color-scheme: dark)", color: tc.dark },
    ],
  };
}

// 글이 바뀌면 바로 보여야 해서 요청마다 DB를 읽는다. 캐시는 CloudFront 단계에서 붙인다(이후 단계).
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  await ensureMigrated(); // 새 버전의 데이터 변경(인스턴스마다 한 번 확인)
  const sv = await getSite();
  // 관리 화면·로그인 같은 운영 화면은 템플릿 스킨 대신 기본 스킨 틀(스킨을 망쳐도 되돌릴 수 있게)
  const path = (await headers()).get("x-wip-path") ?? "";
  const ops = /^\/(admin|login|otp|setup)(\/|$)/.test(path);
  const shellSkin = ops && sv.skin.startsWith("t:") ? "default" : sv.skin;
  const css = themeCss(sv.accent, sv.accentDark);
  const t = await getT("public", sv.lang);
  const [menu, cats, pages, boards, ads] = await Promise.all([getMenu(), getCategories(), getPages(), getBoards(), getAds().catch(() => ({} as AdsSettings))]);
  const ids = ["latest", ...cats.map((c) => c.id)];
  const lists = await Promise.all(ids.map((id) => getPosts(id, cats)));
  const postsByCat = Object.fromEntries(ids.map((id, i) => [id, lists[i]]));
  const settings = await getSettings().catch(() => null);
  const home = await getHome().catch(() => ({ mode: "blog" as const, blocks: [] }));
  const groups = buildNav(menu, cats, postsByCat, pages, boards, settings?.boardsLabel, settings?.boardGroups, home.mode === "blocks" ? "/latest" : "/", { latest: t("nav.latest"), archive: t("nav.archive"), boards: t("nav.boards") });
  const latest = postsByCat.latest?.[0];
  const c = await currentUser().catch(() => null);
  // 머리말: 알림 종(사이트 안 알림)과 쪽지(안 읽은 쪽지)를 따로 센다
  const [unread, dms] = c?.user.nick ? await Promise.all([unreadCount(c.user.sub).catch(() => 0), unreadDms(c.user.sub).catch(() => 0)]) : [0, 0];
  const me = c?.user.nick ? { nick: c.user.nick, gradeName: t(`grade.${c.user.grade}`), admin: c.user.grade === "admin", unread, dms } : null;
  const st = c ? otpState(c.user) : null;
  const banner = st === "grace" ? (
    <div className="otp-banner"><span><b>{t("otpBanner.grace.title")}</b> {t("otpBanner.grace.body", { n: daysLeft(c!.user.otpDue) })}</span><Link className="btn solid" href="/otp/setup">{t("otpBanner.setup")}</Link></div>
  ) : st === "overdue" ? (
    <div className="otp-banner warn"><span><b>{t("otpBanner.overdue.title")}</b> {t("otpBanner.overdue.body")}</span><Link className="btn solid" href="/otp/setup">{t("otpBanner.setup")}</Link></div>
  ) : st === "required" ? (
    <div className="otp-banner warn"><span><b>{t("otpBanner.required.title")}</b> {t("otpBanner.required.body")}</span><Link className="btn solid" href="/otp/setup">{t("otpBanner.setup")}</Link></div>
  ) : null;
  return (
    <html lang={LANG_TAG[sv.lang]} className={jetbrains.variable} data-skin={shellSkin} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: isSiteSkin(sv.skin) && siteSkin!.sunTheme ? THEME_SCRIPT : THEME_SCRIPT_SYSTEM }} />
        {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
      </head>
      <body>
        <I18nProvider lang={sv.lang} tz={sv.timeZone} bundle="public" dict={dictFor(sv.lang, "public")}>
        <BrandProvider value={{ name: sv.name, logo: sv.logo, skin: sv.skin, operator: sv.operator, since: sv.since }}>
          {sv.skin.startsWith("t:") && <ShellGuard ops={ops} />}
          <SkinShell skin={shellSkin} groups={groups} latestPostHref={latest ? `/posts/${latest.slug}` : null} me={me} banner={banner}>{children}</SkinShell>
          {me && <DmPopup />}
        </BrandProvider>
        </I18nProvider>
        {adsLive(ads) && <AdsLoader client={ads.client!} />}
      </body>
    </html>
  );
}
