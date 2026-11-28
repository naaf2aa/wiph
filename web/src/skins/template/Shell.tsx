import "server-only";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Me } from "@/components/chrome";
import { Icon } from "@/components/Icon";
import { getSite, type SiteView } from "@/lib/brand";
import type { NavGroup } from "@/lib/nav";
import { loadSkin, renderTemplate, TSKIN_PREFIX, type BlockName, type LoadedSkin, type TemplateName } from "@/lib/tskin";
import { site as cfg } from "@/site";
import { DefaultShell } from "../default/Shell";
import { TemplateChrome } from "./Chrome";
import { TemplateSubNav } from "./SubNavSlot";
import { toReact } from "./render";
import { getT } from "@/i18n/server";
import { LANG_TAG } from "@/i18n/core";

/* 템플릿 스킨의 공통 틀. layout.liquid를 그리고 {% content %} 자리에 화면 내용을 넣는다.
   스킨을 못 읽거나 그리다 실패하면 기본 스킨으로 대신 그린다(사이트가 멈추지 않게). */
export const isTemplateSkin = (skin: string) => skin.startsWith(TSKIN_PREFIX);

/** 템플릿에 넘기는 사이트 값 */
export function siteData(sv: SiteView) {
  const logo = sv.logo.type === "image" ? { type: "image", src: sv.logo.src, width: sv.logo.width ?? null, height: sv.logo.height ?? null, text: sv.name } : { type: "text", text: sv.logo.type === "text" ? sv.logo.text : sv.name, src: null };
  // icon: 관리 > 사이트의 파비콘 주소(없으면 null). 스킨이 메뉴 막대 같은 곳에 작은 그림으로 쓴다
  return { name: sv.name, lang: LANG_TAG[sv.lang], description: sv.description, about: sv.about, operator: sv.operator, logo, icon: sv.favicon, since: sv.since, year: new Date().getFullYear(), footer_links: cfg.footerLinks.map((l) => ({ href: l.href, label: l.label })), rss: "/rss.xml", privacy: "/privacy", search: "/search" };
}
export const meData = (me: Me) => (me ? { nick: me.nick, grade: me.gradeName, admin: me.admin, unread: me.unread, dms: me.dms, initial: [...me.nick][0] ?? "" } : null);
export const menuData = (groups: NavGroup[]) => groups.map((g) => ({ label: g.top.label, href: g.top.href, count: g.top.n ?? null, children: g.kids.map((k) => ({ label: k.label, href: k.href, count: k.n ?? null })) }));

/** 로그인·알림·쪽지·관리 링크({% account %}) */
type T = Awaited<ReturnType<typeof getT<"public">>>;
function Account({ me, t }: { me: Me; t: T }) {
  if (!me) return <span className="wip-account"><Link className="wip-login" href="/login">{t("shell.login")}</Link></span>;
  return (
    <span className="wip-account">
      <Link className="wip-ic" href="/messages" aria-label={me.dms ? t("shell.dmsUnread", { n: me.dms }) : t("shell.dms")}><Icon name="mail" />{me.dms > 0 && <span className="wip-badge">{me.dms >= 50 ? "50+" : me.dms}</span>}</Link>
      <Link className="wip-ic" href="/notifications" aria-label={me.unread ? t("shell.notiUnread", { n: me.unread }) : t("shell.noti")}><Icon name="bell" />{me.unread > 0 && <span className="wip-badge">{me.unread >= 50 ? "50+" : me.unread}</span>}</Link>
      {me.admin && <Link className="wip-admin" href="/admin">{t("shell.admin")}</Link>}
      <Link className="wip-me" href="/me" aria-label={t("shell.me", { nick: me.nick })}>{[...me.nick][0]}</Link>
    </span>
  );
}
const SearchBox = ({ t }: { t: T }) => (
  <form className="wip-search" role="search" action="/search"><input type="search" name="q" placeholder={t("shell.search")} aria-label={t("shell.searchLabel")} maxLength={40} /><button type="submit" aria-label={t("shell.searchGo")}><Icon name="search" /></button></form>
);

/** 지금 스킨이 템플릿 스킨이면 불러온다 */
export async function currentTemplateSkin(): Promise<LoadedSkin | null> {
  const sv = await getSite();
  return isTemplateSkin(sv.skin) ? loadSkin(sv.skin.slice(TSKIN_PREFIX.length)) : null;
}

/** 화면 템플릿(home·list·post·page) 그리기. 템플릿이 없거나 실패하면 null(코어 화면을 쓴다) */
export async function renderPage(name: TemplateName, data: Record<string, unknown>, slots: Partial<Record<BlockName, ReactNode>>, me: Me = null): Promise<ReactNode | null> {
  const s = await currentTemplateSkin();
  if (!s) return null;
  const sv = await getSite();
  const html = await renderTemplate(s, name, { site: siteData(sv), me: meData(me), ...data });
  return html === null ? null : <div className="tskin-page" data-template={name}>{toReact(html, slots)}</div>;
}

export async function TemplateShell({ skin, groups, me, banner, children }: { skin: string; groups: NavGroup[]; latestPostHref: string | null; me: Me; banner?: ReactNode; children: ReactNode }) {
  const s = await loadSkin(skin.slice(TSKIN_PREFIX.length));
  const sv = await getSite();
  const html = s ? await renderTemplate(s, "layout", { site: siteData(sv), me: meData(me), menu: menuData(groups), page: {} }) : null;
  const t = await getT("public", sv.lang);
  if (!s || html === null) return <DefaultShell groups={groups} me={me} banner={banner}>{children}</DefaultShell>;
  return (
    <>
      <a className="skiplink" href="#view">{t("shell.skip")}</a>
      {s.css && <link rel="stylesheet" href={s.css} precedence="tskin" />}
      {toReact(html, {
        content: <div id="view" className="tskin-view" tabIndex={-1}>{banner}<TemplateSubNav groups={groups}>{children}</TemplateSubNav></div>,
        account: <Account me={me} t={t} />,
        search_box: <SearchBox t={t} />,
      })}
      <TemplateChrome />
    </>
  );
}
