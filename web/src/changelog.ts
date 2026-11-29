/* 바뀐 점. 새 버전을 낼 때 맨 위에 더한다(web/package.json의 version과 맞춘다).
   설치한 사이트의 관리 화면은 제작자 사이트의 /api/version 에서 이 목록을 받아 "새 버전 있음 · 바뀐 점"을 보여 준다.
   breaking: 업데이트할 때 손으로 할 일이 있으면 적는다(0.x 동안 깨지는 변경은 여기에 꼭 표시). */
/** en: 영어 사이트에 보일 바뀐 점(없으면 notes) */
export type Release = { version: string; date: string; notes: string[]; en?: string[]; breaking?: string[] };

export const CHANGELOG: Release[] = [
  {
    version: "0.14.0", date: "2026-11-29",
    notes: [
      "도커 실험판: AWS 없이 내 서버(VPS·집 서버·NAS)에서 docker compose 하나로 설치(amd64·arm64). DB는 ExtendDB(PostgreSQL), 저장소는 Garage, HTTPS는 Caddy. 안내: docs/docker.md",
      "도커 설치는 메일을 내 메일 서버(SMTP)로 보내고, 업데이트는 docker compose pull로 해요. 제작자에게 사용량 집계를 보내지 않아요",
      "AWS 설치는 바뀐 동작이 없어요",
    ],
    en: [
      "Experimental Docker release: install on your own server (VPS, home server, NAS) with a single docker compose, on amd64 and arm64. Database: ExtendDB (PostgreSQL), storage: Garage, HTTPS: Caddy. Guide: docs/docker.en.md",
      "Docker installs send mail through your own mail server (SMTP) and update with docker compose pull. They don't send usage reports to the maker",
      "No behavior changes for AWS installs",
    ],
  },
  {
    version: "0.13.0", date: "2026-11-28",
    notes: [
      "다국어: 사이트 언어를 한국어·영어·중국어(간체)·일본어·프랑스어·스페인어 중에서 고르기(관리 > 사이트 > 언어와 시간대). 방문자 화면, 관리 화면, 메일, 알림, AI 결과가 그 언어로 나와요. 한국어 밖의 번역은 AI(Claude)로 만들었고 원어민 검수 전이에요",
      "닉네임에 사이트 언어 글자를 쓸 수 있음(일본어 사이트는 가나·한자, 중국어 사이트는 한자). 중국어·일본어 사이트는 그 나라 시스템 글꼴과 줄바꿈",
      "사이트 시간대: 날짜·예약 발행·통계·OTP 기한을 사이트 시간대로(처음 값 서울). 예약 발행 칸이 브라우저 시간대로 읽히던 문제 고침",
      "설치 마법사가 사이트 언어로 기본 카테고리·게시판 이름을 만듦, 영어 사이트의 AI 회원 이름은 영어 낱말로",
      "템플릿 스킨: {{ \"키\" | t }} 필터와 skin.json strings(언어별 문구), site.lang 값. 견본 스킨 두 개가 여섯 언어를 지원",
      "코어 CSS에 body 여백 0(템플릿 스킨마다 지우지 않아도 됨)",
    ],
    en: [
      "Languages: choose Korean, English, Simplified Chinese, Japanese, French or Spanish as the site language (Admin > Site > Language and time zone). Visitor screens, admin screens, emails, notifications and AI results follow it. Translations other than Korean were generated with AI (Claude) and haven't been reviewed by native speakers yet",
      "Nicknames can use the site language's script (kana and kanji on Japanese sites, hanzi on Chinese sites). Chinese and Japanese sites use local system fonts and line breaking",
      "Site time zone: dates, scheduled posts, stats and OTP deadlines use the site time zone (default Seoul). Fixed scheduled-post fields being read in the browser's time zone",
      "The setup wizard creates default categories and boards in the site language; AI member names use English words on English sites",
      "Template skins: a {{ \"key\" | t }} filter with skin.json strings per language, and site.lang. Both sample skins support all six languages",
      "Core CSS sets body margin to 0 (no need to reset it in each template skin)",
    ],
  },
  { version: "0.12.3", date: "2026-11-27", notes: ["설치 보고에 실제 사이트 주소를 보냄", "관리 > SEO 검색 결과 미리보기 글꼴 정리"] },
  { version: "0.12.2", date: "2026-11-27", notes: ["원클릭 설치: 스택을 지울 때 사이트 버킷을 먼저 비워서 지우기가 한 번에 끝남(설치 틀 5판)"] },
  { version: "0.12.1", date: "2026-11-27", notes: ["메일 보내기 준비 화면 표시 다듬기"] },
  { version: "0.12.0", date: "2026-11-27", notes: ["관리 > 로그인: Google·카카오·네이버 로그인 키를 관리 화면에서 넣기(단계별 안내, 시크릿 암호화)", "원클릭 설치: 관리 > 구독에서 메일 보내기 준비(도메인 인증, AWS 발송 승인 신청을 화면에서), 시험 메일 받을 주소 넣기 (설치 틀 4판)"] },
  { version: "0.11.4", date: "2026-11-27", notes: ["원클릭 설치: 도메인 연결 스택 갱신의 읽기 권한을 서비스별로 묶어 정리(설치 틀 3판)"] },
  { version: "0.11.3", date: "2026-11-27", notes: ["원클릭 설치: 도메인 연결 때 스택 갱신에 필요한 읽기 권한(설치 틀 2판), 연결이 되돌려지면 이유를 보여 줌"] },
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
