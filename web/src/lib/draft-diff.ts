/* AI로 작성: 이전 초안과 지금 초안을 문단 단위로 비교한다(브라우저에서 씀).
   바뀐 곳(hunk)마다 유지(이전 초안 쪽을 맞춤) / 되돌리기(지금 초안을 예전 문단으로) / 지우기(지금 초안에서 뺌)를 고른다. */
export type Hunk = { oldStart: number; oldLen: number; newStart: number; newLen: number };

/** 빈 줄로 문단을 나눈다. 코드 블록(```) 안의 빈 줄에서는 나누지 않는다 */
export function blocks(s: string): string[] {
  const out: string[] = [];
  let buf: string[] = [], fence = false;
  for (const line of s.split("\n")) {
    if (/^\s*```/.test(line)) fence = !fence;
    if (!fence && !line.trim()) { if (buf.length) { out.push(buf.join("\n").trim()); buf = []; } continue; }
    buf.push(line);
  }
  if (buf.length) out.push(buf.join("\n").trim());
  return out.filter(Boolean);
}
export const join = (b: string[]) => b.join("\n\n");

export function diffBlocks(a: string[], b: string[]): Hunk[] {
  const n = a.length, m = b.length;
  if (n * m > 250_000) return []; // 너무 길면 비교하지 않는다
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: Hunk[] = [];
  let i = 0, j = 0, cur: Hunk | null = null;
  const flush = () => { if (cur) { out.push(cur); cur = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { flush(); i++; j++; continue; }
    cur ??= { oldStart: i, oldLen: 0, newStart: j, newLen: 0 };
    if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { cur.newLen++; j++; } else { cur.oldLen++; i++; }
  }
  flush();
  return out;
}

const splice = (arr: string[], start: number, len: number, put: string[]) => [...arr.slice(0, start), ...put, ...arr.slice(start + len)];

/** 유지: 이전 초안에 이 바뀐 곳을 반영해 더 이상 다르게 보이지 않게 한다 */
export function keepHunk(prev: string, draft: string, h: Hunk) {
  const a = blocks(prev), b = blocks(draft);
  return { prev: join(splice(a, h.oldStart, h.oldLen, b.slice(h.newStart, h.newStart + h.newLen))), draft };
}
/** 되돌리기: 지금 초안의 이 부분을 이전 문단으로 */
export function revertHunk(prev: string, draft: string, h: Hunk) {
  const a = blocks(prev), b = blocks(draft);
  return { prev, draft: join(splice(b, h.newStart, h.newLen, a.slice(h.oldStart, h.oldStart + h.oldLen))) };
}
/** 빼기: 지금 초안에서 빼고, 이전 초안의 해당 문단도 빼서 표시가 남지 않게 */
export function dropHunk(prev: string, draft: string, h: Hunk) {
  const a = blocks(prev), b = blocks(draft);
  return { prev: join(splice(a, h.oldStart, h.oldLen, [])), draft: join(splice(b, h.newStart, h.newLen, [])) };
}

/** 미리보기용 마크다운: 문단마다(누르면 "이 문단만 다시 쓰기"), 바뀐 곳마다 자리표시 문단으로 감싸고, ⟦ ⟧에 번호를 붙인다 */
export function markForPreview(draft: string, hunks: Hunk[]): string {
  const b = blocks(draft);
  const starts = new Map<number, number>(), ends = new Map<number, number[]>(), dels = new Map<number, number[]>();
  hunks.forEach((h, k) => {
    if (h.newLen === 0) { dels.set(h.newStart, [...(dels.get(h.newStart) ?? []), k]); return; }
    starts.set(h.newStart, k);
    const e = h.newStart + h.newLen - 1; ends.set(e, [...(ends.get(e) ?? []), k]);
  });
  const out: string[] = [];
  b.forEach((t, i) => {
    (dels.get(i) ?? []).forEach((k) => out.push(`@@CHD:${k}@@`));
    if (starts.has(i)) out.push(`@@CHS:${starts.get(i)}@@`);
    out.push(`@@BS:${i}@@`, t, "@@BE@@");
    (ends.get(i) ?? []).forEach(() => out.push("@@CHE@@"));
  });
  (dels.get(b.length) ?? []).forEach((k) => out.push(`@@CHD:${k}@@`));
  let m = 0;
  return join(out).replace(/⟦/g, () => `@@AIS:${m++}@@`).replace(/⟧/g, "@@AIE@@");
}

/** 변환된 HTML에서 자리표시를 누를 수 있는 요소로 바꾼다 */
const attr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/** labels: 화면 언어로 된 안내(브라우저 컴포넌트가 넘긴다) */
export function decoratePreview(html: string, labels: { chg: string; del: string; add: string }): string {
  return html
    .replace(/<p>@@CHS:(\d+)@@<\/p>/g, `<div class="ai-chg" data-h="$1" tabindex="0" role="button" aria-label="${attr(labels.chg)}">`)
    .replace(/<p>@@CHE@@<\/p>/g, "</div>")
    .replace(/<p>@@BS:(\d+)@@<\/p>/g, '<div class="ws-blk" data-b="$1">')
    .replace(/<p>@@BE@@<\/p>/g, "</div>")
    .replace(/<p>@@CHD:(\d+)@@<\/p>/g, `<button type="button" class="ai-del" data-h="$1">${attr(labels.del)}</button>`)
    .replace(/@@AIS:(\d+)@@/g, `<mark class="ai-add" data-m="$1" tabindex="0" role="button" aria-label="${attr(labels.add)}">`)
    .replace(/@@AIE@@/g, "</mark>");
}

/** 문단 하나를 바꾼다(이 문단만 다시 쓰기). 이전 초안은 바꾸기 전 초안으로 두어 '바뀐 곳'으로 보이게 한다 */
export function replaceBlock(draft: string, i: number, text: string) {
  const b = blocks(draft);
  if (i < 0 || i >= b.length) return { prev: draft, draft };
  return { prev: draft, draft: join(splice(b, i, 1, blocks(text))) };
}

/** AI로 다듬기: 원래 글에 고른 바뀐 곳(hunks의 번호)만 다듬은 글에서 가져온다 */
export function applyHunks(orig: string, next: string, hunks: Hunk[], chosen: Set<number>): string {
  const a = blocks(orig), b = blocks(next), out: string[] = [];
  let i = 0;
  hunks.forEach((h, k) => {
    out.push(...a.slice(i, h.oldStart));
    out.push(...(chosen.has(k) ? b.slice(h.newStart, h.newStart + h.newLen) : a.slice(h.oldStart, h.oldStart + h.oldLen)));
    i = h.oldStart + h.oldLen;
  });
  out.push(...a.slice(i));
  return join(out);
}

/** 원래 글에 있던 사진 표시·링크 주소 중 결과에서 빠진 것 */
export function lostTokens(orig: string, next: string): string[] {
  const pick = (s: string) => new Set([...s.matchAll(/!\[\]\(photo:\w+\)|\]\(([^)\s]+)\)|<(https?:\/\/[^>\s]+)>/g)].map((m) => m[1] ?? m[2] ?? m[0]));
  const after = pick(next);
  return [...pick(orig)].filter((t) => !after.has(t));
}
