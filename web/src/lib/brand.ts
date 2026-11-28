import "server-only";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { bumpContent, memo } from "./content-cache";
import { site, type LogoConfig, type Skin } from "@/site";
import { siteSkin } from "@/skins/site";
import { cookies } from "next/headers";
import { TSKIN_PREFIX } from "./tskin-id";
import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { DEFAULT_LANG, isLang, type Lang } from "@/i18n/core";
import { setZoneHint } from "./zone";

/* 관리 > 사이트: 이름·설명·소개·운영자, 로고, 파비콘, 스킨, 강조색. 다시 배포하지 않아도 바로 바뀐다.
   site.config.json 값이 처음 값이고, SITE/BRAND에 저장한 값이 그 위에 덮인다(비운 칸은 설정 파일 값).
   로고·파비콘 이미지는 올린 사진(media/<id>)을 가리킨다. */
export type BrandLogo = { type: "text"; text: string } | { type: "image"; key: string; w: number; h: number } | { type: "skin" | "deltav" };
export type Brand = { name?: string; description?: string; about?: string; operator?: string; contact?: string; privacyEffective?: string; since?: number; logo?: BrandLogo; favicon?: { key: string }; skin?: Skin; accent?: string; accentDark?: string; lang?: Lang; timeZone?: string };
export type SiteView = { name: string; description: string; about: string; operator: string; contact: string; privacyEffective: string; since: number; logo: LogoConfig; favicon: string | null; skin: Skin; accent?: string; accentDark?: string; lang: Lang; timeZone: string };

export async function getBrand(): Promise<Brand> {
  if (!TABLE) return {};
  const [b] = await memo("brand", async () => {
    const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "BRAND" } }));
    const { PK: _p, SK: _s, ...rest } = (r.Item ?? {}) as Record<string, unknown>;
    void _p; void _s;
    return [rest as Brand];
  });
  return b ?? {};
}
export async function saveBrand(b: Brand): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "BRAND", ...b } }));
  await bumpContent();
}

/** 지금 화면에 쓸 사이트 정보(설정 파일 + 관리 화면 값) */
export async function getSite(): Promise<SiteView> {
  const b = await getBrand().catch(() => ({}) as Brand);
  // 스킨: (관리자 미리보기) → 관리 화면 값 → 설정 파일 값. 이 빌드에 없거나 지워진 스킨이면 기본 스킨
  const preview = await previewSkin();
  const want = preview ?? b.skin ?? site.skin ?? "default";
  const skin: Skin = (siteSkin && want === siteSkin.id) || (want.startsWith(TSKIN_PREFIX) && (await templateSkinIds()).includes(want.slice(TSKIN_PREFIX.length))) ? want : "default";
  const name = b.name || site.name;
  let logo: LogoConfig = b.logo?.type === "image" ? { type: "image", src: `/${b.logo.key}/640.webp`, width: b.logo.w, height: b.logo.h } : b.logo?.type === "text" ? { type: "text", text: b.logo.text } : b.logo ? { type: "skin" } : site.logo;
  // 글자 로고가 비었으면(배포판 기본) 사이트 이름
  if (logo.type === "text" && !logo.text) logo = { type: "text", text: name };
  // 스킨 그림 로고는 그 스킨에 로고가 있을 때만. 없으면 사이트 이름 글자
  if ((logo.type === "skin" || logo.type === "deltav") && !(skin !== "default" && siteSkin?.Logo)) logo = { type: "text", text: name };
  const lang = isLang(b.lang) ? b.lang : DEFAULT_LANG, timeZone = validTz(b.timeZone) ?? DEFAULT_TZ;
  setZoneHint({ lang, tz: timeZone });
  return {
    name, description: b.description || site.description, about: b.about || site.about, operator: b.operator || site.operator,
    contact: b.contact || site.contact.privacy, privacyEffective: b.privacyEffective || site.privacyEffective, since: b.since || site.since,
    logo, favicon: b.favicon ? `/${b.favicon.key}/640.webp` : null,
    skin,
    accent: b.accent ?? site.theme.accent, accentDark: b.accentDark ?? site.theme.accentDark,
    // 사이트 언어·시간대(관리 > 사이트). 처음 값은 한국어·서울
    lang, timeZone,
  };
}

export const DEFAULT_TZ = "Asia/Seoul";
/** IANA 시간대 이름이면 그대로, 아니면 null */
export function validTz(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  try { new Intl.DateTimeFormat("en", { timeZone: v }); return v; } catch { return null; }
}

/** 올려 둔 템플릿 스킨 id(콘텐츠 버전마다 한 번 읽는다) */
async function templateSkinIds(): Promise<string[]> {
  if (!TABLE) return [];
  return memo("tskin-ids", async () => {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "TSKINS" }, ProjectionExpression: "id" }));
    return (r.Items ?? []).map((i) => String(i.id));
  });
}
/** 관리 > 사이트의 "미리보기": 그 브라우저에서만 다른 스킨으로 보인다(쿠키, 1시간) */
export const PREVIEW_COOKIE = "wip_skin_preview";
async function previewSkin(): Promise<string | null> {
  try { const v = (await cookies()).get(PREVIEW_COOKIE)?.value; return v && /^(default|t:[a-z0-9-]{2,32}|[a-z0-9-]{2,32})$/.test(v) ? v : null; } catch { return null; }
}
