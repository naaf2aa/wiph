import "server-only";
import { cache } from "react";
import { getSite } from "./brand";
import { DEFAULT_ZONE, type Zone } from "./zone";

/** 사이트 언어·시간대(관리 > 사이트). 요청마다 한 번 읽는다 */
export const getZone = cache(async (): Promise<Zone> => {
  const sv = await getSite().catch(() => null);
  return sv ? { lang: sv.lang, tz: sv.timeZone } : DEFAULT_ZONE;
});
