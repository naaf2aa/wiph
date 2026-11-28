/* 다국어 핵심(서버·브라우저 공용). 설계: docs/plans/2026-11-28 다국어와 도커 이미지.md "1단계 설계"
   - 사전은 묶음 셋: public(방문자 화면), admin(관리 화면), mail(메일·푸시·RSS). src/i18n/<언어>/<묶음>.json
   - 키는 화면별 이름(점으로 잇기): t("nav.search"). ko가 원본이고, 다른 언어에 없는 키는 ko로 보여 준다
     (서버가 ko 위에 그 언어를 덮은 사전을 만들어 쓰고, 브라우저에는 그 묶음 하나만 보낸다. 이 파일은 사전을 직접 싣지 않는다)
   - 끼우기: "글 {n}개" + { n: 3 }
   - 복수형: 값을 { "one": "…", "other": "…" }로 두면 vars.n으로 Intl.PluralRules가 고른다(zero·two·few·many도 됨)
   - 새 언어: LANGS에 더하고 같은 모양의 json을 둔다(빠진 키는 ko로) */

export const LANGS = ["ko", "en", "zh", "ja", "fr", "es"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "ko";
export const isLang = (v: unknown): v is Lang => typeof v === "string" && (LANGS as readonly string[]).includes(v);
/** 언어 고르기 화면에 보일 이름(그 언어로 쓴다) */
export const LANG_NAMES: Record<Lang, string> = { ko: "한국어", en: "English", zh: "简体中文", ja: "日本語", fr: "Français", es: "Español" };
/** BCP 47 태그: <html lang>, Intl, OG locale */
export const LANG_TAG: Record<Lang, string> = { ko: "ko-KR", en: "en-US", zh: "zh-CN", ja: "ja-JP", fr: "fr-FR", es: "es-ES" };
export const OG_LOCALE: Record<Lang, string> = { ko: "ko_KR", en: "en_US", zh: "zh_CN", ja: "ja_JP", fr: "fr_FR", es: "es_ES" };

export type Bundle = "public" | "admin" | "mail";
type Plural = { other: string; zero?: string; one?: string; two?: string; few?: string; many?: string };
type Tree = { [k: string]: string | Plural | Tree };
export type Dict = Tree;

/* 키 타입: ko 사전의 잎(문자열이나 복수형 묶음)까지의 경로 */
type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : T[K] extends { other: string } ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>; // 주의: 값이 담긴 묶음에 "other" 키를 쓰지 않는다(복수형으로 읽힌다)
}[keyof T & string];
export type Keys = { public: Leaves<typeof import("./ko/public.json")>; admin: Leaves<typeof import("./ko/admin.json")>; mail: Leaves<typeof import("./ko/mail.json")> };
export type Vars = Record<string, string | number | null | undefined>;
export type TFn<B extends Bundle> = (key: Keys[B], vars?: Vars) => string;

function pick(d: Dict | undefined, key: string): string | Plural | undefined {
  let cur: unknown = d;
  for (const part of key.split(".")) { if (!cur || typeof cur !== "object") return undefined; cur = (cur as Tree)[part]; }
  return typeof cur === "string" || (cur && typeof cur === "object" && "other" in cur) ? (cur as string | Plural) : undefined;
}

const rulesCache = new Map<Lang, Intl.PluralRules>();
const rules = (lang: Lang) => { let r = rulesCache.get(lang); if (!r) { r = new Intl.PluralRules(LANG_TAG[lang]); rulesCache.set(lang, r); } return r; };

/** 사전에서 문구를 찾아 끼운다. 없으면 키를 그대로(빠진 곳이 화면에서 보이게) */
export function translate(lang: Lang, dict: Dict | undefined, key: string, vars?: Vars): string {
  let v = pick(dict, key);
  if (v === undefined) return key;
  if (typeof v !== "string") {
    const n = Number(vars?.n);
    const cat = Number.isFinite(n) ? (n === 0 && v.zero !== undefined ? "zero" : rules(lang).select(n)) : "other";
    v = (v as Plural)[cat as keyof Plural] ?? v.other;
  }
  return vars ? v.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k] ?? "") : m)) : v;
}

export function makeT<B extends Bundle>(lang: Lang, bundle: B, dict: Dict | undefined): TFn<B> {
  void bundle;
  return (key, vars) => translate(lang, dict, key, vars);
}

/** base 위에 over를 덮는다(빠진 키는 base 값) */
export function overlay(base: Dict, over: Dict | undefined): Dict {
  if (!over) return base;
  const out: Dict = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = base[k];
    out[k] = v && typeof v === "object" && !("other" in v) && b && typeof b === "object" && !("other" in b) ? overlay(b as Dict, v as Dict) : v;
  }
  return out;
}
