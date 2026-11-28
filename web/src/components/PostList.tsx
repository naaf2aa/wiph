"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { Thumb } from "@/lib/post-meta";
import { setStored, useStored } from "@/lib/useStored";
import { useBrand } from "./brand-context";
import { useT } from "@/i18n/client";

export type ListItem = {
  slug: string; href?: string; notice?: boolean; title: string; excerpt: string; date: string; cat: string; src: string; w: number; h: number;
  // 기본 스킨용
  catId: string; dateLong: string; iso: string; minutes: number; photoCount: number; photos: Thumb[];
};

/* 갤러리형(사진 비율을 살린 벽돌 쌓기)과 리스트형. 카테고리마다 마지막으로 고른 방식을 기억한다.
   기본 스킨은 리스트형을 읽기 중심 피드(제목·요약·작은 사진, 사진 글은 사진 세 장 띠)로, 갤러리형을 사진 격자로 그린다. */
export function PostList({ storeKey, defaultMode, items, head }: { storeKey: string; defaultMode: "gallery" | "list"; items: ListItem[]; head: ReactNode }) {
  const t = useT("public");
  const skin = useBrand().skin;
  const stored = useStored(`mode-${storeKey}`, defaultMode);
  const mode = stored === "gallery" || stored === "list" ? stored : defaultMode;
  const choose = (m: "gallery" | "list") => setStored(`mode-${storeKey}`, m);

  if (skin === "default") {
    return (
      <>
        <div className="list-head">
          {head}
          {items.some((p) => p.src) && (
            <div className="ds-views" role="group" aria-label={t("postList.view")}>
              <button type="button" aria-pressed={mode === "list"} onClick={() => choose("list")}>{t("boardIdNo.list")}</button>
              <button type="button" aria-pressed={mode === "gallery"} onClick={() => choose("gallery")}>{t("postList.photos")}</button>
            </div>
          )}
        </div>
        {mode === "gallery" && items.some((p) => p.src) ? <PhotoGrid items={items} /> : <Feed items={items} />}
        {!items.length && <div className="empty"><span>{t("postList.noPostsYet")}</span></div>}
      </>
    );
  }

  return (
    <>
      <div className="list-head">
        {head}
        <div className="head-tools">
          <div className="toggle" role="group" aria-label={t("postList.view")}>
            <button type="button" aria-pressed={mode === "gallery"} onClick={() => choose("gallery")}>{t("postList.gallery")}</button>
            <button type="button" aria-pressed={mode === "list"} onClick={() => choose("list")}>{t("postList.list")}</button>
          </div>
        </div>
      </div>
      {mode === "list" ? (
        <div className="rows">
          {items.map((p) => (
            <Link key={p.slug} className="row" href={p.href ?? `/posts/${p.slug}`}>
              <span className="num">{p.date}</span>
              <span><b>{p.notice && <span className="notice-chip">{t("boardList.notice")}</span>}{p.title}</b><span className="ex">{p.excerpt}</span></span>
              <span className="cat">{p.cat}</span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="gallery-cols">
          {items.map((p, i) => (
            <Link key={p.slug} className="gitem" href={p.href ?? `/posts/${p.slug}`}>
              <div className="ph">
                {p.src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.src} width={p.w} height={p.h} alt="" loading={i < 4 ? "eager" : "lazy"} decoding="async" />
                ) : <div className="ph-empty" aria-hidden="true">{p.title}</div>}
              </div>
              <div className="cap"><b>{p.notice && <span className="notice-chip">{t("boardList.notice")}</span>}{p.title}</b><span className="num">{p.date.slice(5)}</span></div>
            </Link>
          ))}
        </div>
      )}
      {!items.length && <div className="empty"><span>{t("postList.noPostsYet")}</span></div>}
    </>
  );
}

/* 사진이 세 장 이상인 글은 목록에서도 사진이 주인공(세 장 띠), 그 밖에는 오른쪽에 작은 표지 */
function Feed({ items }: { items: ListItem[] }) {
  const t = useT("public");
  return (
    <ol className="ds-feed">
      {items.map((p, i) => {
        const strip = p.photoCount >= 3 && p.photos.length >= 3;
        const href = p.href ?? `/posts/${p.slug}`;
        const eager = i < 3 ? "eager" : "lazy";
        return (
          <li key={p.slug} className={`ds-item${strip || !p.src ? " no-thumb" : ""}`}>
            <div>
              <div className="ds-meta">
                {p.cat && <Link href={`/category/${p.catId}`}>{p.cat}</Link>}
                <time className="num" dateTime={p.iso}>{p.dateLong}</time>
                {!p.notice && <span className={p.photoCount >= 3 ? undefined : "rt"}>{p.photoCount >= 3 ? t("postList.photos2", { photoCount: p.photoCount }) : t("postList.minRead", { minutes: p.minutes })}</span>}
              </div>
              <h2><Link href={href}>{p.notice && <span className="notice-chip">{t("boardList.notice")}</span>}{p.title}</Link></h2>
              {p.excerpt && <p>{p.excerpt}</p>}
            </div>
            {strip ? (
              <Link className="ds-strip" href={href} tabIndex={-1} aria-hidden="true">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.photos.slice(0, 3).map((ph) => <img key={ph.src} src={ph.src} width={ph.w} height={ph.h} alt="" loading={eager} decoding="async" />)}
              </Link>
            ) : p.src ? (
              <Link className="ds-thumb" href={href} tabIndex={-1} aria-hidden="true">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.src} width={p.w} height={p.h} alt="" loading={eager} decoding="async" />
              </Link>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function PhotoGrid({ items }: { items: ListItem[] }) {
  return (
    <div className="ds-grid">
      {items.map((p, i) => p.src ? (
        <Link key={p.slug} className="ds-tile" href={p.href ?? `/posts/${p.slug}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.src} width={p.w} height={p.h} alt="" loading={i < 6 ? "eager" : "lazy"} decoding="async" />
          <span>{p.title}<small className="num">{p.dateLong}</small></span>
        </Link>
      ) : (
        // 사진 없는 글도 격자에서 빠지지 않게 글자 칸으로
        <Link key={p.slug} className="ds-tile text" href={p.href ?? `/posts/${p.slug}`}>
          <b>{p.title}</b><small className="num">{p.dateLong}</small>
        </Link>
      ))}
    </div>
  );
}
