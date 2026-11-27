import pkg from "../package.json";

/* WIPHCore: 블로그·게시판·AI·관리 화면과 인프라(web/, infra/)를 묶은 이름. 사이트(sites/<이름>)와 스킨(src/skins/<이름>)은 그 위에 얹는다.
   버전은 web/package.json의 version. 배포할 때 커밋(뒤에 +가 붙으면 커밋하지 않은 변경이 섞임)을 함께 적는다. */
export const CORE = { name: "WIPHCore", version: pkg.version, commit: process.env.NEXT_PUBLIC_CORE_COMMIT ?? "dev" } as const;
export const coreLabel = () => `${CORE.name} ${CORE.version} · ${CORE.commit}`;
