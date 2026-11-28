import "server-only";
import { cache } from "react";
import { getSite } from "@/lib/brand";
import { DEFAULT_LANG, makeT, overlay, type Bundle, type Dict, type Lang } from "./core";
import koPublic from "./ko/public.json";
import koAdmin from "./ko/admin.json";
import koMail from "./ko/mail.json";
import enPublic from "./en/public.json";
import enAdmin from "./en/admin.json";
import enMail from "./en/mail.json";
import zhPublic from "./zh/public.json";
import zhAdmin from "./zh/admin.json";
import zhMail from "./zh/mail.json";
import jaPublic from "./ja/public.json";
import jaAdmin from "./ja/admin.json";
import jaMail from "./ja/mail.json";
import frPublic from "./fr/public.json";
import frAdmin from "./fr/admin.json";
import frMail from "./fr/mail.json";
import esPublic from "./es/public.json";
import esAdmin from "./es/admin.json";
import esMail from "./es/mail.json";

/* 서버 쪽 다국어. 서버 컴포넌트·API에서 const t = await getT("public")
   브라우저 컴포넌트에는 레이아웃이 dictFor(lang, 묶음)을 <I18nProvider>로 내려 준다 */
const KO: Record<Bundle, Dict> = { public: koPublic as Dict, admin: koAdmin as Dict, mail: koMail as Dict };
const RAW: Record<Lang, Partial<Record<Bundle, Dict>>> = {
  ko: {},
  en: { public: enPublic as Dict, admin: enAdmin as Dict, mail: enMail as Dict },
  zh: { public: zhPublic as Dict, admin: zhAdmin as Dict, mail: zhMail as Dict },
  ja: { public: jaPublic as Dict, admin: jaAdmin as Dict, mail: jaMail as Dict },
  fr: { public: frPublic as Dict, admin: frAdmin as Dict, mail: frMail as Dict },
  es: { public: esPublic as Dict, admin: esAdmin as Dict, mail: esMail as Dict },
};
const merged = new Map<string, Dict>();

/** 그 언어 사전(빠진 키는 ko로 채움) */
export function dictFor(lang: Lang, bundle: Bundle): Dict {
  const k = `${lang}:${bundle}`;
  let d = merged.get(k);
  if (!d) { d = lang === "ko" ? KO[bundle] : overlay(KO[bundle], RAW[lang][bundle]); merged.set(k, d); }
  return d;
}

/** 사이트 언어(관리 > 사이트). 요청마다 한 번 읽는다 */
export const getLang = cache(async (): Promise<Lang> => (await getSite().catch(() => null))?.lang ?? DEFAULT_LANG);

/** 언어를 주지 않으면 사이트 언어 */
export async function getT<B extends Bundle>(bundle: B, lang?: Lang) {
  const l = lang ?? (await getLang());
  return makeT(l, bundle, dictFor(l, bundle));
}
