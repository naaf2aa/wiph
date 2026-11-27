import type { ReactNode } from "react";
import type { Me } from "@/components/chrome";
import type { NavGroup } from "@/lib/nav";
import type { Skin } from "@/site";
import { DefaultShell } from "./default/Shell";
import { siteSkin } from "./site";
import { isTemplateSkin, TemplateShell } from "./template/Shell";

/* 스킨 등록부. WIPHCore(나머지 코드)는 스킨을 이 파일로만 가져온다.
   - default: 읽기 중심 기본 스킨(배포판에 들어 있는 유일한 스킨)
   - 템플릿 스킨: 관리 화면에서 올린 Liquid 템플릿 + CSS("t:<id>"). ./template, lib/tskin.ts
   - 사이트 전용 스킨: sites/<사이트>/skin/ 을 두면 빌드할 때 ./site 로 복사된다(scripts/site-skin.sh). 약속은 ./types.ts
   스타일은 ./default/skin.css, ./site/skin.css(레이아웃이 불러옴), 공통 스타일은 src/app/globals.css. */
export { siteSkin };
/** 지금 고른 스킨이 사이트 전용 스킨인지 */
export const isSiteSkin = (skin: Skin) => !!siteSkin && skin === siteSkin.id;

export function SkinShell(p: { skin: Skin; groups: NavGroup[]; latestPostHref: string | null; me: Me; banner?: ReactNode; children: ReactNode }) {
  if (isTemplateSkin(p.skin)) return <TemplateShell {...p} />;
  if (siteSkin && p.skin === siteSkin.id) { const S = siteSkin.Shell; return <S groups={p.groups} latestPostHref={p.latestPostHref} me={p.me} banner={p.banner}>{p.children}</S>; }
  return <DefaultShell groups={p.groups} me={p.me} banner={p.banner}>{p.children}</DefaultShell>;
}

/** 관리자 댓글 옆 표시(스킨에 로고가 있을 때만). 없으면 null */
export { AdminMark } from "./admin-mark";
