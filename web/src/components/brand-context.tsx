"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { LogoConfig, Skin } from "@/site";

/* 화면(클라이언트 컴포넌트)이 쓰는 사이트 정보: 레이아웃이 관리 화면 값까지 합쳐 내려준다 */
export type BrandView = { name: string; logo: LogoConfig; skin: Skin; operator: string; since: number };
const Ctx = createContext<BrandView | null>(null);
export function BrandProvider({ value, children }: { value: BrandView; children: ReactNode }) { return <Ctx.Provider value={value}>{children}</Ctx.Provider>; }
export function useBrand(): BrandView {
  const v = useContext(Ctx);
  if (!v) throw new Error("BrandProvider가 없어요"); // 개발용 i18n-ok
  return v;
}
