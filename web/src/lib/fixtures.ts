// 예시 데이터. TABLE_NAME이 없을 때(로컬)와 scripts/seed.mjs의 원본으로 쓴다.
import type { Category, MenuItem, Post } from "./types";

export const CATEGORIES: Category[] = [
  { id: "photo", name: "사진", order: 10, view: "gallery" },
  { id: "make", name: "만들기", order: 20, view: "list" },
  { id: "plant", name: "식물재배기", parent: "make", order: 21 },
  { id: "a1181", name: "A1181 개조", parent: "make", order: 22 },
  { id: "mouse", name: "IBM 마우스 복각", parent: "make", order: 23 },
  { id: "clock", name: "LED 탁상 시계", parent: "make", order: 24, archivedAt: "2026.02", ex: "7세그먼트 표시부와 나무 케이스로 만든 시계. 3화로 끝났어요." },
  { id: "summer25", name: "2025 여름 사진", order: 30, view: "gallery", archivedAt: "2026.01", ex: "장마 사이사이 찍은 사진 모음이에요." },
];

export const MENU: MenuItem[] = [
  { key: "latest", show: true },
  { key: "cat-photo", show: true, kids: "always" },
  { key: "cat-make", show: true, kids: "always" },
  { key: "archive", show: true },
];

const at = (d: string) => `${d}T12:00:00.000Z`;
const P = (key: string, w: number, h: number, extra: Partial<import("./types").Photo> = {}) => ({ key: `sample/${key}.jpg`, w, h, ...extra });

const photoPost = (slug: string, date: string, cat: string, title: string, excerpt: string, img: [string, number, number], exif: string, more: [string, number, number, string][] = []): Post => ({
  slug, title, category: cat, excerpt, status: "published",
  publishedAt: at(date), createdAt: at(date), updatedAt: at(date),
  cover: P(img[0], img[1], img[2]),
  photos: Object.fromEntries([[ "01", P(img[0], img[1], img[2], { cap: title, exif, showExif: true }) ], ...more.map(([k, w, h, cap], i) => [String(i + 2).padStart(2, "0"), P(k, w, h, { cap, exif, showExif: true })])]),
  body: [excerpt, "", "![](photo:01)", "", ...more.map((_, i) => `![](photo:${String(i + 2).padStart(2, "0")})`), "", "사진을 누르면 크게 볼 수 있어요. 원본은 보관만 하고, 사이트에는 긴 변 2560px로 줄인 사진을 올려요."].join("\n"),
});

const makerPost = (slug: string, date: string, cat: string, title: string, excerpt: string, img: [string, number, number]): Post => ({
  slug, title, category: cat, excerpt, status: "published",
  publishedAt: at(date), createdAt: at(date), updatedAt: at(date),
  cover: P(img[0], img[1], img[2]),
  photos: { "01": P(img[0], img[1], img[2], { cap: "작업대 사진" }) },
  body: [`${excerpt} 영상에서 다 못 보여 드린 내용을 여기에 이어서 적어요.`, "", "![](photo:01)", "", "자료는 정리되는 대로 이 글에 추가하고, 바뀐 부분은 글 아래에 날짜와 함께 남길게요."].join("\n"),
});

export const POSTS: Post[] = [
  {
    slug: "plant-grower-1", title: "식물재배기 1화, 부품 목록과 회로도", category: "plant",
    excerpt: "영상에 나온 부품과 회로도, 펌웨어를 모았어요.", status: "published",
    publishedAt: at("2026-11-18"), createdAt: at("2026-11-18"), updatedAt: at("2026-11-18"), obsidian: true,
    cover: P("plant-1", 1600, 1067),
    photos: { "01": P("plant-1", 1600, 1067, { cap: "조립을 마친 1차 시제품" }) },
    youtube: { title: "식물재배기 1화, 상자부터 만든다", url: "https://www.youtube.com/", length: "12:48", thumb: P("plant-1-yt", 1600, 900) },
    files: [
      { name: "부품목록_v1.pdf", size: "184KB", type: "PDF" },
      { name: "회로도_v1.png", size: "1.2MB", type: "PNG" },
      { name: "firmware_v1.zip", size: "36KB", type: "ZIP" },
    ],
    body: [
      "식물재배기 1화 영상에서 쓴 부품과 회로도를 정리했어요. 영상에서 빠르게 지나간 배선 부분은 아래 회로도를 보면서 따라 하시면 돼요.",
      "", "![](photo:01)", "",
      "## 부품 목록",
      "- ESP32-C3 개발 보드 1개",
      "- 풀스펙트럼 LED 바 3W × 4개",
      "- MOSFET 모듈(IRLZ44N) 1개, 12V 2A 어댑터 1개",
      "- 토양 수분 센서(정전식) 1개",
      "", "## 펌웨어 설정",
      "```arduino",
      "// 하루 조명 시간(분). 잎채소는 14~16시간",
      "const int LIGHT_ON_MIN = 16 * 60;",
      "const int PWM_DUTY     = 180;   // 0~255, 첫 주는 70%",
      "```",
      "", "첫 주에는 밝기를 70%로 두고, 잎 끝이 타지 않으면 조금씩 올리세요. 자세한 이유는 2화에서 실험 데이터와 함께 다룰게요.",
    ].join("\n"),
  },
  photoPost("hangang-dawn", "2026-11-16", "photo", "새벽 한강, 장노출 열두 장", "해 뜨기 40분 전부터 30초 노출로 찍었어요.", ["hangang", 1600, 1067], "X-T5 · 23mm · f/8 · 30s · ISO 125", [["hangang-2", 1600, 1067, "같은 자리, 몇 분 뒤"]]),
  photoPost("euljiro-night", "2026-11-12", "photo", "을지로 골목의 밤", "간판 불이 꺼지기 전 한 시간.", ["eulji", 1600, 2000], "X-T5 · 33mm · f/1.4 · 1/60s · ISO 1600"),
  makerPost("a1181-plan", "2026-11-09", "a1181", "A1181 맥북 개조 계획", "2009년 흰색 맥북에 새 보드를 넣는 계획이에요.", ["a1181", 1600, 1600]),
  photoPost("jeju-film", "2026-11-05", "photo", "제주 동쪽 해안, 필름 스캔", "Portra 400 두 롤에서 고른 사진이에요.", ["jeju", 1600, 1067], "FM2 · 50mm · Portra 400"),
  makerPost("ibm-mouse-stl", "2026-10-30", "mouse", "IBM 마우스 복각, STL 공개", "껍데기 3D 모델과 출력 설정을 올려요.", ["mouse", 1600, 1200]),
  photoPost("ginkgo-road", "2026-10-27", "photo", "은행나무 길", "사흘 사이에 다 떨어졌어요.", ["ginkgo", 1600, 2400], "X-T5 · 56mm · f/2 · 1/500s · ISO 160"),
  photoPost("foggy-ridge", "2026-10-21", "photo", "안개 낀 능선", "지리산 노고단에서.", ["ridge", 1600, 900], "X-T5 · 90mm · f/5.6 · 1/250s · ISO 200"),
  makerPost("plant-grower-0", "2026-10-14", "plant", "식물재배기 0화, 왜 만드나", "시판 재배기를 뜯어 보고 직접 만들기로 한 이유.", ["plant-0", 1600, 1067]),
  makerPost("led-clock-3", "2025-11-02", "clock", "LED 탁상 시계 3화, 케이스 마감", "호두나무 케이스에 오일 마감을 했어요.", ["clock-3", 1600, 1067]),
  photoPost("rainy-season-break", "2025-08-14", "summer25", "장마 사이 맑은 날", "비 그친 오후 두 시간.", ["summer-ridge", 1600, 1067], "X-T5 · 23mm · f/8 · 1/320s · ISO 125"),
  photoPost("yeongdo-alley", "2025-07-03", "summer25", "부산 영도 골목", "해 지고 나서 걸은 길.", ["yeongdo", 1600, 2000], "X-T5 · 33mm · f/1.4 · 1/30s · ISO 3200"),
];
