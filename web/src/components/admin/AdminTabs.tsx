"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/i18n/client";

/* 관리 메뉴. "콘텐츠" 탭 안에는 글 목록·글쓰기·AI로 작성·가져오기·페이지가 버튼으로 나뉜다. */
const CONTENT = [["/admin", "tabs.posts"], ["/admin/write", "tabs.write"], ["/admin/ai", "tabs.ai"], ["/admin/import", "tabs.import"], ["/admin/ai-manage", "tabs.aiManage"], ["/admin/pages", "tabs.pages"]] as const;
const TABS = [["/admin", "tabs.content"], ["/admin/boards", "tabs.boards"], ["/admin/notices", "tabs.notices"], ["/admin/access", "tabs.access"], ["/admin/members", "tabs.members"], ["/admin/login", "tabs.login"], ["/admin/reports", "tabs.reports"], ["/admin/menu", "tabs.menu"], ["/admin/home", "tabs.home"], ["/admin/stats", "tabs.stats"], ["/admin/site", "tabs.site"], ["/admin/subscribers", "tabs.subscribers"], ["/admin/seo", "tabs.seo"], ["/admin/ads", "tabs.ads"], ["/admin/backup", "tabs.backup"], ["/admin/update", "tabs.update"], ["/admin/installs", "tabs.installs"]] as const;
const inContent = (p: string) => CONTENT.some(([h]) => p === h || (h !== "/admin" && p.startsWith(h)));

/** oneClick: 원클릭 설치 사이트만 "업데이트" 탭(터미널로 업데이트하는 설치에는 없다). maker: 제작자 사이트만 "설치 현황" */
export function AdminTabs({ oneClick = false, maker = false }: { oneClick?: boolean; maker?: boolean }) {
  const t = useT("admin");
  const path = usePathname();
  const tabs = TABS.filter(([h]) => (oneClick || h !== "/admin/update") && (maker || h !== "/admin/installs"));
  const content = inContent(path);
  const cur = content ? "/admin" : TABS.slice().reverse().find(([h]) => h !== "/admin" && path.startsWith(h))?.[0] ?? "/admin";
  const sub = CONTENT.slice().reverse().find(([h]) => path === h || (h !== "/admin" && path.startsWith(h)))?.[0];
  return (
    <>
      <nav className="admin-tabs" aria-label={t("adminTabs.adminMenu")}>
        {tabs.map(([h, l]) => <Link key={h} href={h} aria-current={cur === h ? "page" : undefined}>{t(l)}</Link>)}
      </nav>
      {content && (
        <nav className="admin-sub" aria-label={t("adminTabs.content")}>
          {CONTENT.map(([h, l]) => <Link key={h} href={h} className="btn" aria-current={sub === h ? "page" : undefined}>{t(l)}</Link>)}
        </nav>
      )}
    </>
  );
}
