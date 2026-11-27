/* 바뀐 점. 새 버전을 낼 때 맨 위에 더한다(web/package.json의 version과 맞춘다).
   설치한 사이트의 관리 화면은 제작자 사이트의 /api/version 에서 이 목록을 받아 "새 버전 있음 · 바뀐 점"을 보여 준다.
   breaking: 업데이트할 때 손으로 할 일이 있으면 적는다(0.x 동안 깨지는 변경은 여기에 꼭 표시). */
export type Release = { version: string; date: string; notes: string[]; breaking?: string[] };

export const CHANGELOG: Release[] = [
  { version: "0.11.2", date: "2026-11-27", notes: ["원클릭 설치: 설치 코드를 잃어버렸을 때 새로 받기(배포 도우미), 업데이트 알림에서 바로 업데이트 화면으로"] },
  { version: "0.11.1", date: "2026-11-27", notes: ["원클릭 설치: 머리말 로고가 설치 마법사에서 정한 사이트 이름을 따름, 관리 메뉴에 업데이트 탭"] },
  {
    version: "0.11.0", date: "2026-11-27",
    notes: [
      "원클릭 설치: AWS 콘솔에서 스택 하나로 설치(도구·명령어 없이), 관리 화면에서 업데이트",
      "패스키로 가입·로그인, 설치 코드로 첫 관리자 만들기, 복구 코드",
      "관리 > 사이트: 도메인 연결(인증서·주소 자동), 연락 메일·처리방침 시행일·시작 연도",
      "AI로 다듬기: 이미 쓴 글을 정도·요청을 골라 다듬고 바뀐 문단만 골라 넣기",
      "템플릿 스킨에 하위 메뉴 줄",
    ],
  },
  {
    version: "0.10.0", date: "2026-11-27",
    notes: [
      "새 버전 알림과 바뀐 점(관리 화면), 업데이트 명령(scripts/update.sh), 데이터 변경 자동 실행",
      "게시판 갤러리 보기: 게시판마다 목록형·갤러리형, 사진 없는 글 막기",
      "연재 묶기: 글 아래 이전 화·다음 화, AI로 작성에서 지난 화를 자료로",
      "질문 게시판: 답변 채택과 해결됨 표시",
      "템플릿 스킨: Liquid 템플릿과 CSS로 만든 스킨을 관리 화면에서 올리고 미리보고 되돌리기",
      "첫 화면 구성: 블로그 목록 또는 블록 배치(게시판·블로그·공지·인기 글·질문·연재), 커뮤니티형 처음 배치",
      "관리 > 사이트: 이름·로고·파비콘·스킨·강조색, 쪽지함 팝업·읽음 표시",
    ],
  },
  { version: "0.9.0", date: "2026-11-24", notes: ["WIPHCore 첫 공개 버전"] },
];
export const LATEST = CHANGELOG[0];

/** "0.10.0" > "0.9.0" 같은 비교. a가 크면 양수 */
export function cmpVersion(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10) || 0), pb = b.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d; }
  return 0;
}
