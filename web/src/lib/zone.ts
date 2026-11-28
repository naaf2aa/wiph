/* 사이트 시간대·언어로 날짜를 다룬다(서버·브라우저 공용, 순수 함수).
   Zone은 서버에서 await getZone()(lib/zone-server.ts), 브라우저에서 useZone()(i18n/client.tsx)으로 받는다.
   예전 이름: kstDate→fmtYmd, longDate→fmtLong, krDate→fmtLongDay, kstMdhm→fmtMdhm, kstYmdHm→fmtYmdHm, kstShort→fmtShort, localKst→toLocalInput */
import { DEFAULT_LANG, LANG_TAG, type Lang } from "@/i18n/core";

export type Zone = { lang: Lang; tz: string };
export const DEFAULT_ZONE: Zone = { lang: DEFAULT_LANG, tz: "Asia/Seoul" };

/* 서버의 깊은 동기 코드(OTP 기한 날짜 세기처럼 하루 단위라 어긋나도 최대 하루인 곳)만 쓰는 값.
   한 서버(Lambda)는 사이트 하나만 맡으니, getSite()가 읽을 때마다 마지막 값을 적어 둔다. 화면 표기에는 쓰지 않는다 */
let hint: Zone = DEFAULT_ZONE;
export const setZoneHint = (z: Zone) => { hint = z; };
export const zoneHint = () => hint;

type Parts = { y: number; m: number; d: number; h: number; mi: number; s: number };
const partFmt = new Map<string, Intl.DateTimeFormat>();
function fmtFor(tz: string) {
  let f = partFmt.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }); partFmt.set(tz, f); }
  return f;
}
const ms = (t: number | string | Date) => (typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) : t.getTime());
/** 그 시각의 사이트 시간대 달력 값 */
export function parts(t: number | string | Date, tz: string): Parts {
  const o: Record<string, number> = {};
  for (const p of fmtFor(tz).formatToParts(new Date(ms(t)))) if (p.type !== "literal") o[p.type] = Number(p.value);
  return { y: o.year, m: o.month, d: o.day, h: o.hour === 24 ? 0 : o.hour, mi: o.minute, s: o.second };
}
const p2 = (n: number) => String(n).padStart(2, "0");

/** 사이트 시간대의 날짜 "YYYY-MM-DD"(통계·예약·하루 한 번 등) */
export const ymd = (z: Zone, t: number | string | Date = Date.now()) => { const p = parts(t, z.tz); return `${p.y}-${p2(p.m)}-${p2(p.d)}`; };
/** "YYYY-MM" */
export const ym = (z: Zone, t: number | string | Date = Date.now()) => ymd(z, t).slice(0, 7);
/** UTC와의 차이(분). 서울이면 540 */
export function offsetMin(z: Zone, t: number | string | Date = Date.now()): number {
  const p = parts(t, z.tz);
  return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms(t) / 1000) * 1000) / 60000);
}
/** "+09:00" 꼴 */
export const offsetStr = (z: Zone, t: number | string | Date = Date.now()) => { const o = offsetMin(z, t); const a = Math.abs(o); return `${o < 0 ? "-" : "+"}${p2(Math.floor(a / 60))}:${p2(a % 60)}`; };

/** datetime-local 칸 값("YYYY-MM-DDTHH:MM", 사이트 시간대) */
export const toLocalInput = (z: Zone, t: number | string | Date) => { const p = parts(t, z.tz); return `${p.y}-${p2(p.m)}-${p2(p.d)}T${p2(p.h)}:${p2(p.mi)}`; };
/** datetime-local 칸 값(사이트 시간대)을 ISO(UTC)로. 잘못된 값이면 null */
export function fromLocalInput(z: Zone, v: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(v);
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0));
  // 벽시계 시각에서 그때의 시간대 차이를 빼고, 서머타임 경계를 위해 한 번 더 맞춘다
  let t = wall - offsetMin(z, wall) * 60000;
  t = wall - offsetMin(z, t) * 60000;
  return new Date(t).toISOString();
}

/* 화면 표기(사이트 언어). ko는 지금까지 쓰던 꼴(2026.11.19, 2026년 11월 19일)을 그대로 지킨다 */
const intl = new Map<string, Intl.DateTimeFormat>();
function df(z: Zone, o: Intl.DateTimeFormatOptions, tz = z.tz) {
  const k = `${z.lang}|${tz}|${JSON.stringify(o)}`;
  let f = intl.get(k);
  if (!f) { f = new Intl.DateTimeFormat(LANG_TAG[z.lang], { timeZone: tz, ...o }); intl.set(k, f); }
  return f;
}
const HM: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };

/** 2026.11.19 · Nov 19, 2026 */
export function fmtYmd(iso: string | number, z: Zone): string {
  if (!Number.isFinite(ms(iso))) return "";
  if (z.lang === "ko") { const p = parts(iso, z.tz); return `${p.y}.${p2(p.m)}.${p2(p.d)}`; }
  return df(z, { dateStyle: "medium" }).format(ms(iso));
}
/** 2026년 11월 19일 · November 19, 2026 */
export function fmtLong(iso: string | number, z: Zone): string {
  if (!Number.isFinite(ms(iso))) return "";
  return df(z, { dateStyle: "long" }).format(ms(iso));
}
/** 날짜만 있는 값("2026-11-19")을 긴 꼴로(시간대와 상관없이 그 날짜) */
export function fmtLongDay(day: string, z: Zone): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return df(z, { dateStyle: "long" }, "UTC").format(Date.UTC(y, m - 1, d));
}
/** 11.19 14:30 · Nov 19, 14:30 */
export function fmtMdhm(iso: string | number, z: Zone): string {
  if (!Number.isFinite(ms(iso))) return "";
  if (z.lang === "ko") { const p = parts(iso, z.tz); return `${p2(p.m)}.${p2(p.d)} ${p2(p.h)}:${p2(p.mi)}`; }
  return df(z, { month: "short", day: "numeric", ...HM }).format(ms(iso));
}
/** 2026.11.19 14:30 · Nov 19, 2026, 14:30 */
export function fmtYmdHm(iso: string | number, z: Zone): string {
  if (!Number.isFinite(ms(iso))) return "";
  if (z.lang === "ko") { const p = parts(iso, z.tz); return `${p.y}.${p2(p.m)}.${p2(p.d)} ${p2(p.h)}:${p2(p.mi)}`; }
  return df(z, { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" }).format(ms(iso));
}
/** 목록용: 오늘이면 14:30, 아니면 11.19 · Nov 19 */
export function fmtShort(iso: string | number, z: Zone, now = Date.now()): string {
  if (!Number.isFinite(ms(iso))) return "";
  const p = parts(iso, z.tz);
  if (ymd(z, iso) === ymd(z, now)) return `${p2(p.h)}:${p2(p.mi)}`;
  return z.lang === "ko" ? `${p2(p.m)}.${p2(p.d)}` : df(z, { month: "short", day: "numeric" }).format(ms(iso));
}
/** 1,234 · 1,234 (사이트 언어의 숫자 꼴) */
export const fmtNum = (n: number, z: Zone) => n.toLocaleString(LANG_TAG[z.lang]);
/** 14:30 */
export const fmtHm = (iso: string | number, z: Zone) => { const p = parts(iso, z.tz); return `${p2(p.h)}:${p2(p.mi)}`; };
