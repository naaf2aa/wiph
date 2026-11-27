import type { ComponentType, ReactElement, ReactNode } from "react";
import type { Me } from "@/components/chrome";
import type { NavGroup } from "@/lib/nav";

/* 사이트 전용 스킨의 약속. 기본 배포판에는 사이트 스킨이 없고(기본 스킨만), 사이트가 sites/<사이트>/skin/ 을 두면
   빌드할 때 web/src/skins/site/ 로 복사되어 쓰인다(scripts/site-skin.sh). 이 폴더는 저장소에 올리지 않는다. */
export type ShellProps = { groups: NavGroup[]; latestPostHref: string | null; me: Me; banner?: ReactNode; children: ReactNode };
export type OgArgs = { title: string; meta: string; bg: string | null; siteName: string };
export type SiteSkin = {
  id: string;
  /** 관리 > 사이트의 스킨 고르기에 보이는 이름과 설명 */
  name: string;
  ex: string;
  Shell: ComponentType<ShellProps>;
  /** 스킨의 그림 로고(로고 설정 "스킨 로고", 관리자 댓글 표시). 없으면 글자 로고만 */
  Logo?: ComponentType<{ id: string; className?: string }>;
  /** 브라우저 위쪽 색(라이트·다크) */
  themeColor: { light: string; dark: string };
  /** 자동 화면 모드를 서울 해 뜨고 지는 시각에 맞춘다(기본은 기기 설정을 따름) */
  sunTheme?: boolean;
  /** 사진 없는 글의 공유 이미지(1200×630). 없으면 기본 모양 */
  og?: (a: OgArgs) => ReactElement;
  /** 기본 파비콘(SVG 글자). 관리 > 사이트에서 올린 파비콘이 있으면 그것이 먼저 */
  icon?: string;
};
