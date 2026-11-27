// 화면에 쓰는 한국 시각 표기
const p = (n: number) => String(n).padStart(2, "0");
const k = (iso: string) => new Date(Date.parse(iso) + 9 * 3600000);
export const kstMdhm = (iso: string) => { const d = k(iso); return `${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
export const kstYmdHm = (iso: string) => { const d = k(iso); return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
/** 목록용: 오늘이면 시:분, 아니면 월.일 */
export function kstShort(iso: string, now = Date.now()) {
  const d = k(iso), t = new Date(now + 9 * 3600000);
  return d.toISOString().slice(0, 10) === t.toISOString().slice(0, 10) ? `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}` : `${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}`;
}
