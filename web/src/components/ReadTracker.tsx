"use client";

import { useEffect, useRef } from "react";

/* 끝까지 읽음 세기: 글 끝(이 요소)이 화면에 들어오고, 연 지 minSec초가 지났으면 한 번 보낸다.
   빨리 훑어 내린 것은 세지 않는다. 쿠키·IP 없이 주소별 숫자만 센다(관리 > 통계의 읽기 비율). */
export function ReadTracker({ minSec }: { minSec: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const start = Date.now();
    let sent = false, timer: number | undefined;
    const send = () => {
      if (sent) return; sent = true;
      const body = JSON.stringify({ p: location.pathname, read: 1 });
      if (!navigator.sendBeacon?.("/api/hit", new Blob([body], { type: "application/json" }))) fetch("/api/hit", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
    };
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || sent) return;
      const wait = minSec * 1000 - (Date.now() - start);
      if (wait <= 0) send();
      else { window.clearTimeout(timer); timer = window.setTimeout(() => { if (el.getBoundingClientRect().top < innerHeight * 1.5) send(); }, wait); }
    });
    io.observe(el);
    return () => { io.disconnect(); window.clearTimeout(timer); };
  }, [minSec]);
  return <span ref={ref} aria-hidden="true" className="read-end" />;
}
