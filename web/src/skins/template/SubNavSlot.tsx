"use client";

import { usePathname } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { CurrentCtx, SubNav } from "@/components/chrome";
import type { NavGroup } from "@/lib/nav";

/* 템플릿 스킨의 하위 메뉴 줄. 기본 스킨처럼 화면 내용 위에 지금 묶음(카테고리·게시판 영역)의 하위 메뉴를 놓는다.
   글 화면은 주소만으로 위치를 알 수 없어 페이지가 <NavCurrent>로 알려 준다. 스킨은 .subnav와 a[aria-current]로 꾸민다 */
export function TemplateSubNav({ groups, children }: { groups: NavGroup[]; children: ReactNode }) {
  const pathname = usePathname();
  const [override, setOverride] = useState<string | null>(null);
  const setCurrent = useCallback((h: string | null) => setOverride(h), []);
  return (
    <CurrentCtx.Provider value={setCurrent}>
      <SubNav groups={groups} current={override ?? pathname} />
      {children}
    </CurrentCtx.Provider>
  );
}
