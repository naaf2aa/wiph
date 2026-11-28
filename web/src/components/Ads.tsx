"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useT } from "@/i18n/client";

/* 구글 애드센스. 관리 > 광고에서 켜면 레이아웃이 AdsLoader를 넣는다.
   관리·내 정보·로그인 화면에는 광고를 내지 않는다. 스크립트는 한 번만 넣는다.
   CSP의 strict-dynamic 덕분에 nonce가 붙은 앱 스크립트가 만든 스크립트는 따로 nonce 없이 실행된다(nonce를 화면 데이터에 싣지 않는다). */
const PRIVATE_PATH = /^\/(admin|me|login|welcome|otp|notifications)(\/|$)/;
type W = Window & { adsbygoogle?: unknown[] };

export function AdsLoader({ client }: { client: string }) {
  const path = usePathname();
  useEffect(() => {
    if (PRIVATE_PATH.test(path) || document.getElementById("adsbygoogle-js")) return;
    const s = document.createElement("script");
    s.id = "adsbygoogle-js"; s.async = true; s.crossOrigin = "anonymous";
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
    document.head.appendChild(s);
  }, [client, path]);
  return null;
}

/** 직접 정한 자리의 광고 한 칸(반응형) */
export function AdSlot({ client, slot, label: given }: { client: string; slot: string; label?: string }) {
  const t = useT("public");
  const label = given ?? t("ads.ad");
  const ref = useRef<HTMLModElement>(null);
  useEffect(() => {
    if (!ref.current || ref.current.dataset.adsbygoogleStatus) return;
    try { ((window as W).adsbygoogle = (window as W).adsbygoogle || []).push({}); } catch { /* 광고 차단기 등 */ }
  }, [slot]);
  return (
    <aside className="ad-slot" aria-label={label}>
      <ins ref={ref} className="adsbygoogle" style={{ display: "block" }} data-ad-client={client} data-ad-slot={slot} data-ad-format="auto" data-full-width-responsive="true" />
    </aside>
  );
}
