/* 사이트 정보는 web/site.config.json에서 읽는다. 이 파일은 scripts/deploy.sh가 sites/<사이트>/site.config.json을 복사해 만든다(저장소에 올리지 않음).
   로컬 개발은 scripts/use-site.sh <사이트>로 만든다.
   SITE_URL 환경 변수가 있으면 주소는 그것을 따른다(로컬 개발 등). */
import raw from "../site.config.json";

/** 로고: 스킨의 그림 로고(skin. 예전 이름 deltav), 글자(text), 사진(image) */
export type LogoConfig = { type: "skin" | "deltav" } | { type: "text"; text: string } | { type: "image"; src: string; width?: number; height?: number };
export type SiteConfig = {
  name: string;
  altNames: string[];
  domain: string;
  description: string;
  about: string;
  locale: string;
  since: number;
  operator: string;
  contact: { privacy: string };
  privacyEffective: string; // YYYY-MM-DD
  logo: LogoConfig;
  /** 사이트 스킨이 쓰는 부팅 인트로(기본 스킨은 쓰지 않음) */
  intro?: { enabled: boolean; bootLines: string[] };
  footerLinks: { href: string; label: string }[];
  vault: { folder: string };
  theme: { accent?: string; accentDark?: string };
  /** 화면 스킨. 없으면 "default"(읽기 중심 기본 스킨). 그 밖의 값은 sites/<사이트>/skin/ 의 사이트 전용 스킨 id */
  skin?: string;
  /** 테스트 사이트: 검색엔진에 내보내지 않는다(robots·meta noindex) */
  staging?: boolean;
  infra: { name: string; region: string };
};

export const site = raw as unknown as SiteConfig;
/** "default"(기본 스킨) 또는 사이트 전용 스킨 id. 지금 쓰는 스킨은 lib/brand.ts의 getSite().skin */
export type Skin = string;
/** 배포판 이름. 기본 스킨 바닥글에 작게 나온다. */
export const PRODUCT_NAME = "Web Instrumentality Project";
export const SITE_URL = (process.env.SITE_URL || `https://${site.domain}`).replace(/\/$/, "");
export const SITE_HOST = new URL(SITE_URL).hostname;
/** "2026-11-19" → "2026년 11월 19일" */
export const krDate = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return `${y}년 ${m}월 ${dd}일`; };

/** 블로그 RSS. 페이지가 alternates(canonical)를 정하면 레이아웃 것을 통째로 덮으므로 페이지마다 같이 넣는다 */
export const RSS_TYPES = { "application/rss+xml": [{ url: "/rss.xml", title: site.name }] };
