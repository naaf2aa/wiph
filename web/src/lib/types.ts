export type Photo = {
  key: string;
  w: number;
  h: number;
  cap?: string;
  exif?: string;
  showExif?: boolean;
};

export type Category = {
  id: string;
  name: string;
  parent?: string;
  order: number;
  view?: "gallery" | "list";
  archivedAt?: string; // "2026.02"
  ex?: string;
  // 권한(관리 > 권한). 비우면 상위 카테고리, 그것도 없으면 기본값(access.ts)
  read?: import("./access").Level; comment?: import("./access").Level; aiComment?: import("./access").Level; bots?: import("./access").Level;
};

export type Post = {
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  body: string; // 마크다운. 사진은 ![](photo:<id>)
  html?: string; // 저장할 때 만든 본문 HTML(사진 주소는 자리표시)
  cover?: Photo;
  photos?: Record<string, Photo>;
  files?: { name: string; size: string; type: string; key?: string }[];
  youtube?: { title: string; url: string; length: string; thumb: Photo };
  status: "draft" | "published";
  publishedAt: string; // ISO UTC
  createdAt: string;
  updatedAt: string;
  obsidian?: boolean;
  // 검색용(관리 > 글쓰기의 검색 설정). 비우면 제목·요약을 쓴다. noindex면 검색에 내보내지 않는다(사이트맵에서도 뺀다)
  seoTitle?: string;
  seoDescription?: string;
  noindex?: boolean;
  // 가져온 글(관리 > 가져오기)의 원문. canonical이면 검색엔진에 원문 주소를 대표 주소로 알린다
  source?: { url: string; name?: string; canonical?: boolean };
  // 연재: 같은 이름끼리 묶고, 몇 화인지(seriesNo) 순서로 보여 준다
  series?: string;
  seriesNo?: number;
};

export type Page = {
  id: string; // 주소: /<id> 또는 /<상위 id>/<id>
  title: string;
  parent?: string; // 없으면 최상단 메뉴(1단계)
  order: number;
  body: string;
  html: string;
  photos?: Record<string, Photo>;
  updatedAt: string;
};

export type MenuItem = { key: string; show: boolean; kids?: "always" | "active" };
