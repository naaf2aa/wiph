import { photoSrc } from "./media";
import type { Photo, Post } from "./types";

/** 본문에 나오는 순서대로 사진 목록(표지가 본문에 없으면 맨 앞에 넣는다) */
export function postPhotos(p: Pick<Post, "body" | "photos" | "cover">): Photo[] {
  const out: Photo[] = [];
  const seen = new Set<string>();
  const add = (ph?: Photo) => { if (ph && !seen.has(ph.key)) { seen.add(ph.key); out.push(ph); } };
  for (const m of p.body.matchAll(/!\[\]\(photo:(\w+)\)/g)) add(p.photos?.[m[1]]);
  if (p.cover && !seen.has(p.cover.key)) out.unshift(p.cover);
  return out;
}

/** 읽는 데 걸리는 시간(분). 한국어 글을 1분에 500자 정도로 본다. 사진·링크·마크다운 기호는 빼고 센다. */
export function readMinutes(body: string): number {
  const text = body
    .replace(/```[\s\S]*?```/g, (c) => c.slice(0, Math.min(c.length, 400)))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|-]/g, "")
    .replace(/\s+/g, "");
  return Math.max(1, Math.round(text.length / 500));
}

export const longDate = (iso: string) => {
  const k = new Date(Date.parse(iso) + 9 * 3600000);
  return `${k.getUTCFullYear()}년 ${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일`;
};

export type Thumb = { src: string; w: number; h: number; alt: string };
export const thumbOf = (ph: Photo): Thumb => ({ src: photoSrc(ph), w: ph.w, h: ph.h, alt: ph.cap ?? "" });
