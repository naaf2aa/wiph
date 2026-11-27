import type { SiteSkin } from "../types";

/* 기본 배포판: 사이트 전용 스킨이 없다. scripts/site-skin.sh 가 사이트에 skin/ 이 없을 때 이 파일을 web/src/skins/site/ 로 복사한다 */
export const siteSkin: SiteSkin | null = null;
