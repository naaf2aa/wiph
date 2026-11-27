// 게시판 글쓰기 칸의 처음 값(datetime-local, 한국 시각)
const p = (n: number) => String(n).padStart(2, "0");
export function localKst(ms: number) {
  const d = new Date(ms + 9 * 3600000);
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
export function formTimes() {
  const now = Date.now();
  return { minPub: localKst(now), defaultPub: localKst(now + 86400000), defaultExp: localKst(now + 6 * 3600000) };
}
