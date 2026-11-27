import type { StaticImageData } from "next/image";
import type { Photo } from "./types";
import a1181 from "@/samples/a1181.jpg";
import clock3 from "@/samples/clock-3.jpg";
import eulji from "@/samples/eulji.jpg";
import ginkgo from "@/samples/ginkgo.jpg";
import hangang from "@/samples/hangang.jpg";
import hangang2 from "@/samples/hangang-2.jpg";
import jeju from "@/samples/jeju.jpg";
import mouse from "@/samples/mouse.jpg";
import plant0 from "@/samples/plant-0.jpg";
import plant1 from "@/samples/plant-1.jpg";
import plant1yt from "@/samples/plant-1-yt.jpg";
import ridge from "@/samples/ridge.jpg";
import summerRidge from "@/samples/summer-ridge.jpg";
import yeongdo from "@/samples/yeongdo.jpg";

// 예시 이미지는 빌드에 포함돼 /_next/static/media/로 나간다(CloudFront → S3).
// 실제로 올린 사진(media/…)은 3단계에서 S3 웹용 버킷 주소로 바꾼다.
const SAMPLES: Record<string, StaticImageData> = {
  "sample/a1181.jpg": a1181, "sample/clock-3.jpg": clock3, "sample/eulji.jpg": eulji, "sample/ginkgo.jpg": ginkgo,
  "sample/hangang.jpg": hangang, "sample/hangang-2.jpg": hangang2, "sample/jeju.jpg": jeju, "sample/mouse.jpg": mouse,
  "sample/plant-0.jpg": plant0, "sample/plant-1.jpg": plant1, "sample/plant-1-yt.jpg": plant1yt, "sample/ridge.jpg": ridge,
  "sample/summer-ridge.jpg": summerRidge, "sample/yeongdo.jpg": yeongdo,
};

// 올린 사진: key = "media/<id>" → 변환 Lambda가 만든 /media/<id>/{640,1280,2560}.webp
const isMedia = (key: string) => key.startsWith("media/");

/** 작은 그림(목록 썸네일): 올린 사진은 640px 판 */
export function thumbSrc(p: Pick<Photo, "key">): string {
  return isMedia(p.key) ? `/${p.key}/640.webp` : photoSrc(p);
}
export function photoSrc(p: Pick<Photo, "key">): string {
  if (isMedia(p.key)) return `/${p.key}/1280.webp`;
  return SAMPLES[p.key]?.src ?? `/${p.key}`;
}
export function photoSrcSet(key: string): string {
  return isMedia(key) ? `/${key}/640.webp 640w, /${key}/1280.webp 1280w, /${key}/2560.webp 2560w` : "";
}
export function photoFull(key: string): string {
  return isMedia(key) ? `/${key}/2560.webp` : photoSrc({ key });
}
/** 미리 만든 본문 HTML의 사진 자리표시를 실제 주소로 채운다 */
// 사진 키 모양만 받는다. 느슨하게 [^@]+로 찾으면 글쓴이가 본문에 써 넣은 자리표시가 HTML 태그를 가로질러 잡혀
// 속성을 끼워 넣을 수 있었다(11/24 점검).
const KEY = String.raw`(media\/[a-f0-9]{16}|sample\/[a-z0-9.-]+)`;
const TOKEN = new RegExp(`@@(PHOTO|SRCSET|FULL):${KEY}@@`, "g");
export function fillMedia(html: string): string {
  return html.replace(TOKEN, (_, kind: string, k: string) => (kind === "SRCSET" ? photoSrcSet(k) : kind === "FULL" ? photoFull(k) : photoSrc({ key: k })));
}
