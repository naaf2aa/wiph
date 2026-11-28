"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/client";

/* 스킨과 상관없이 모든 화면이 같이 쓰는 동작: 조회 수 세기, 본문 사진 크게 보기, 코드 복사, 알림 토스트.
   스킨의 Shell이 불러 쓰고, 돌려준 nodes를 화면 맨 아래에 그린다. */
let firstHit = true;

export function useChrome(pathname: string) {
  const tt = useT("public");
  // 조회 수 세기(쿠키 없음). 첫 화면에서만 어디서 왔는지(referrer)를 보낸다.
  useEffect(() => {
    const body = JSON.stringify({ p: pathname, r: firstHit ? document.referrer : "internal" });
    firstHit = false;
    try { navigator.sendBeacon("/api/hit", new Blob([body], { type: "application/json" })); } catch { /* 못 보내도 그만 */ }
  }, [pathname]);

  const [lb, setLb] = useState<{ src: string; cap: string; exif: string; from: HTMLElement } | null>(null);
  const lbClose = useRef<HTMLButtonElement>(null);
  const [toast, setToast] = useState<string | null>(null);

  // 본문의 사진 확대, 코드 복사(서버에서 그린 HTML이라 위임으로 처리)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      const z = t.closest<HTMLElement>(".zoom");
      if (z) {
        const img = z.querySelector("img");
        if (img) setLb({ src: z.dataset.full || img.currentSrc || img.src, cap: z.dataset.cap ?? "", exif: z.dataset.exif ?? "", from: z });
        return;
      }
      const c = t.closest<HTMLElement>("[data-copycode]");
      if (c) {
        const pre = c.closest(".code")?.querySelector("pre");
        if (!pre) return;
        navigator.clipboard?.writeText(pre.innerText).then(() => setToast(tt("useChrome.copiedTheCode")), () => setToast(tt("useChrome.couldntCopyPleaseSelect")));
      }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [tt]);
  useEffect(() => { if (lb) lbClose.current?.focus(); }, [lb]);
  const closeLb = () => { const from = lb?.from; setLb(null); from?.focus(); };
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2800); return () => clearTimeout(t); }, [toast]);

  const nodes = (
    <>
      {lb && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label={tt("useChrome.viewPhotoLarger")} onClick={(e) => { if (e.target === e.currentTarget) closeLb(); }}>
          <div style={{ display: "grid", minHeight: 0 }} onClick={(e) => { if (e.target === e.currentTarget) closeLb(); }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={lb.src} alt={lb.cap} />
          </div>
          <div className="lb-cap"><span>{lb.cap}</span><span className="num">{lb.exif}</span></div>
          <button type="button" className="lb-x" ref={lbClose} onClick={closeLb}>{tt("common.close")}</button>
        </div>
      )}
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </>
  );
  return { nodes, setToast, lbOpen: !!lb, closeLb };
}
