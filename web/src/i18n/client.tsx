"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LANG, makeT, type Bundle, type Dict, type Lang, type TFn } from "./core";
import { DEFAULT_ZONE, type Zone } from "@/lib/zone";

/* 브라우저 쪽 다국어. 서버 레이아웃이 <I18nProvider lang bundle dict>로 그 묶음 사전을 내려 주고,
   브라우저 컴포넌트는 const t = useT("public"). 공개 화면에는 public만, 관리 화면에는 admin을 더 싣는다 */
type Ctx = { lang: Lang; tz: string; dicts: Partial<Record<Bundle, Dict>> };
const I18n = createContext<Ctx>({ lang: DEFAULT_LANG, tz: DEFAULT_ZONE.tz, dicts: {} });

/* 컴포넌트 밖 브라우저 함수(올리기 도우미 등)가 오류 문구를 만들 때 쓰는 마지막 사전. 화면을 그린 뒤에만 쓴다(첫 그림에는 쓰지 않는다) */
const last: Ctx = { lang: DEFAULT_LANG, tz: DEFAULT_ZONE.tz, dicts: {} };
const remember = (c: Ctx) => { last.lang = c.lang; last.dicts = { ...last.dicts, ...c.dicts }; };
/** 컴포넌트 밖에서 번역(오류 문구 등). 컴포넌트 안에서는 useT를 쓴다 */
export function tNow<B extends Bundle>(bundle: B, key: Parameters<TFn<B>>[0], vars?: Parameters<TFn<B>>[1]): string {
  return makeT(last.lang, bundle, last.dicts[bundle])(key, vars);
}

export function I18nProvider({ lang, tz, bundle, dict, children }: { lang: Lang; tz?: string; bundle: Bundle; dict: Dict; children: ReactNode }) {
  const parent = useContext(I18n);
  const zoneTz = tz ?? parent.tz;
  const value = useMemo<Ctx>(() => ({ lang, tz: zoneTz, dicts: { ...parent.dicts, [bundle]: dict } }), [lang, zoneTz, bundle, dict, parent.dicts]);
  remember(value);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

export function useT<B extends Bundle>(bundle: B): TFn<B> {
  const { lang, dicts } = useContext(I18n);
  return useMemo(() => makeT(lang, bundle, dicts[bundle]), [lang, bundle, dicts]);
}
export const useLang = () => useContext(I18n).lang;
/** 사이트 언어·시간대(lib/zone.ts의 fmt* 함수에 넘긴다) */
export function useZone(): Zone {
  const { lang, tz } = useContext(I18n);
  return useMemo(() => ({ lang, tz }), [lang, tz]);
}
