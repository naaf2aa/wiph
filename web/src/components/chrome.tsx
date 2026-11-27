"use client";

import Link from "next/link";
import { createContext, useContext, useEffect } from "react";
import type { NavGroup } from "@/lib/nav";

/* 스킨이 같이 쓰는 화면 틀 조각(WIPHCore). 스킨(src/skins/<이름>)은 이것을 가져다 머리·메뉴를 그린다. */
export type Me = { nick: string; gradeName: string; admin: boolean; unread: number; dms: number } | null;

/* 글 화면처럼 주소만으로 메뉴 위치를 알 수 없을 때, 페이지가 <NavCurrent href>로 알려 준다. */
export const CurrentCtx = createContext<(href: string | null) => void>(() => {});
export function NavCurrent({ href }: { href: string }) {
  const set = useContext(CurrentCtx);
  useEffect(() => { set(href); return () => set(null); }, [href, set]);
  return null;
}

/* 모바일 상단 작은 메뉴: 지금 있는 카테고리·게시판·페이지 묶음 안에서만 옮겨 다닌다(하위 항목이 있는 묶음일 때만).
   기본 스킨은 화면 폭과 상관없이 이 줄을 목록 위 칩으로 쓴다. */
export function SubNav({ groups, current }: { groups: NavGroup[]; current: string }) {
  const g = groups.find((x) => x.kids.length > 0 && (current === x.top.href || x.kids.some((k) => k.href === current) || (x.extraOn ?? []).includes(current)));
  if (!g) return null;
  const isBoards = g.top.href.startsWith("/board/");
  const links = isBoards ? g.kids : [{ ...g.top, label: `${g.top.label} 전체` }, ...g.kids];
  return (
    <nav className="subnav" aria-label={`${isBoards ? "게시판" : g.top.label} 안에서 이동`}>
      {links.map((l) => <Link key={l.href} href={l.href} aria-current={current === l.href ? "page" : undefined}>{l.label}</Link>)}
    </nav>
  );
}

