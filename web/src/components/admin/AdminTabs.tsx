"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/* 관리 메뉴. "콘텐츠" 탭 안에는 글 목록·글쓰기·AI로 작성·가져오기·페이지가 버튼으로 나뉜다. */
const CONTENT = [["/admin", "글 목록"], ["/admin/write", "글쓰기"], ["/admin/ai", "AI로 작성"], ["/admin/import", "가져오기"], ["/admin/ai-manage", "AI 정리"], ["/admin/pages", "페이지"]] as const;
const TABS = [["/admin", "콘텐츠"], ["/admin/boards", "게시판"], ["/admin/notices", "공지"], ["/admin/access", "권한"], ["/admin/members", "회원"], ["/admin/login", "로그인"], ["/admin/reports", "신고"], ["/admin/menu", "메뉴·카테고리"], ["/admin/home", "첫 화면"], ["/admin/stats", "통계"], ["/admin/site", "사이트"], ["/admin/subscribers", "구독"], ["/admin/seo", "SEO"], ["/admin/ads", "광고"], ["/admin/backup", "백업"], ["/admin/update", "업데이트"], ["/admin/installs", "설치 현황"]] as const;
const inContent = (p: string) => CONTENT.some(([h]) => p === h || (h !== "/admin" && p.startsWith(h)));

/** oneClick: 원클릭 설치 사이트만 "업데이트" 탭(터미널로 업데이트하는 설치에는 없다). maker: 제작자 사이트만 "설치 현황" */
export function AdminTabs({ oneClick = false, maker = false }: { oneClick?: boolean; maker?: boolean }) {
  const path = usePathname();
  const tabs = TABS.filter(([h]) => (oneClick || h !== "/admin/update") && (maker || h !== "/admin/installs"));
  const content = inContent(path);
  const cur = content ? "/admin" : TABS.slice().reverse().find(([h]) => h !== "/admin" && path.startsWith(h))?.[0] ?? "/admin";
  const sub = CONTENT.slice().reverse().find(([h]) => path === h || (h !== "/admin" && path.startsWith(h)))?.[0];
  return (
    <>
      <nav className="admin-tabs" aria-label="관리 메뉴">
        {tabs.map(([h, l]) => <Link key={h} href={h} aria-current={cur === h ? "page" : undefined}>{l}</Link>)}
      </nav>
      {content && (
        <nav className="admin-sub" aria-label="콘텐츠">
          {CONTENT.map(([h, l]) => <Link key={h} href={h} className="btn" aria-current={sub === h ? "page" : undefined}>{l}</Link>)}
        </nav>
      )}
    </>
  );
}
