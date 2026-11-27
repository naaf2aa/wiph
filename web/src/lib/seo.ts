import "server-only";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { bumpContent, memo } from "./content-cache";
import { site } from "@/site";

/* 관리 > SEO 설정. PK SITE, SK SEO 한 항목.
   - 검색엔진 소유 확인 코드(Google Search Console, 네이버 서치어드바이저, Bing 웹마스터 도구): <head>의 meta로 나간다
   - description: 검색 결과·공유에 쓰는 사이트 설명(비우면 site.config.json의 description)
   - ogImage: 글이 아닌 화면(첫 화면, 카테고리 등)의 기본 공유 이미지(올린 사진)
   - noindex: 사이트 전체를 검색에 내보내지 않는다(시험 중인 사이트용). robots.txt와 meta 둘 다 막는다
   바꾸면 콘텐츠 버전을 올려 다음 요청부터 바로 반영한다. */
export type SeoSettings = {
  google?: string; naver?: string; bing?: string;
  description?: string;
  ogImage?: { key: string; w: number; h: number };
  noindex?: boolean;
};

export async function getSeo(): Promise<SeoSettings> {
  if (!TABLE) return {};
  const [s] = await memo("seo", async () => {
    const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "SEO" } }));
    const { PK: _p, SK: _s, ...rest } = (r.Item ?? {}) as Record<string, unknown>;
    void _p; void _s;
    return [rest as SeoSettings];
  });
  // 테스트 사이트(site.config.json staging)는 늘 검색에서 뺀다
  return site.staging ? { ...(s ?? {}), noindex: true } : s ?? {};
}

export async function saveSeo(s: SeoSettings): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "SEO", ...s } }));
  await bumpContent();
}

/** 확인 코드는 meta content 값만 받는다. 사용자가 meta 태그 전체를 붙여 넣으면 content만 뽑는다. */
export function cleanVerification(v: unknown): string | undefined {
  const raw = String(v ?? "").trim();
  if (!raw) return undefined;
  const m = raw.match(/content\s*=\s*["']([^"']+)["']/i);
  const code = (m ? m[1] : raw).trim();
  return /^[A-Za-z0-9_\-.:=+/]{6,120}$/.test(code) ? code : undefined;
}

/* 검색에 보이는 길이 기준(대략). 한글은 폭이 넓어 영문보다 적게 보인다 */
export const TITLE_MAX = 40, DESC_MAX = 110;
