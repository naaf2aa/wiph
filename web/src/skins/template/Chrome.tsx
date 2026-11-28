"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useChrome } from "@/components/useChrome";
import { useT } from "@/i18n/client";

/* 템플릿 스킨의 동작. 스킨 제작자는 HTML에 data-wip 속성만 달고, 실제 동작은 여기서 한다(스킨은 스크립트를 넣을 수 없다).
   화면이 바뀔 때마다(pathname) 새로 붙인다. "동작 줄이기" 설정이면 움직임 값을 고정하고 인트로를 건너뛴다.
   목록: menu-toggle, theme-toggle, sticky-hide, reveal, pointer, scroll, tilt, intro, tabs, collapse, nav
   그 밖에: 화면 이동 중 <html data-loading>, 그림이 다 오면 img.is-loaded */
type ThemeMode = "auto" | "light" | "dark";
const NEXT: Record<ThemeMode, ThemeMode> = { auto: "light", light: "dark", dark: "auto" };
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 저장 불가 */ } } };
const ms = (v: string | undefined, d: number) => { if (!v) return d; const n = parseFloat(v); return Number.isNaN(n) ? d : /ms$/.test(v) ? n : n * 1000; };

type Label = (m: ThemeMode) => string;
function applyTheme(m: ThemeMode, label: Label) {
  if (m === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = m;
  document.querySelectorAll<HTMLElement>("[data-wip~=theme-toggle]").forEach((b) => { b.dataset.mode = m; b.setAttribute("aria-label", label(m)); });
}

function setup(pathname: string, label: Label): () => void {
  const off: (() => void)[] = [];
  const on = <K extends keyof WindowEventMap>(t: Window | Document | HTMLElement, ev: K | string, fn: (e: Event) => void, o?: AddEventListenerOptions) => { t.addEventListener(ev, fn, o); off.push(() => t.removeEventListener(ev, fn, o)); };
  const all = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel));
  const rm = reduced();
  document.documentElement.classList.add("wip-js"); // 스킨 CSS가 "스크립트가 돈 뒤에만" 숨김·등장 효과를 쓰도록(예: .wip-js .card:not(.in))
  document.documentElement.removeAttribute("data-loading");

  // 지금 위치 표시
  all("[data-wip~=nav] a[href]").forEach((a) => {
    const h = a.getAttribute("href") ?? "";
    const cur = h === pathname || (h !== "/" && pathname.startsWith(h.replace(/\/$/, "") + "/"));
    if (cur) a.setAttribute("aria-current", h === pathname ? "page" : "true"); else a.removeAttribute("aria-current");
  });
  // 메뉴 열고 닫기
  all("[data-wip~=menu-toggle]").forEach((btn) => {
    const target = () => document.querySelector<HTMLElement>(btn.dataset.target || "[data-wip-menu]");
    const set = (open: boolean) => { const t = target(); if (!t) return; t.dataset.open = String(open); btn.setAttribute("aria-expanded", String(open)); document.documentElement.classList.toggle("wip-menu-open", open); };
    set(false);
    on(btn, "click", () => set(target()?.dataset.open !== "true"));
    on(document, "keydown", (e) => { if ((e as KeyboardEvent).key === "Escape") set(false); });
    const t = target(); if (t) on(t, "click", (e) => { if ((e.target as HTMLElement).closest("a[href]")) set(false); });
  });
  // 화면 모드
  applyTheme(((store.get("themeMode") as ThemeMode) || "auto"), label);
  all("[data-wip~=theme-toggle]").forEach((b) => on(b, "click", () => { const m = NEXT[((store.get("themeMode") as ThemeMode) || "auto")]; store.set("themeMode", m); applyTheme(m, label); }));
  // 내리면 숨는 머리말
  const sticky = all("[data-wip~=sticky-hide]");
  if (sticky.length) { let last = scrollY; on(window, "scroll", () => { const y = scrollY, down = y > last + 6, up = y < last - 6; if (down && y > 80) sticky.forEach((s) => (s.dataset.hidden = "true")); else if (up || y < 40) sticky.forEach((s) => (s.dataset.hidden = "false")); if (down || up) last = y; }, { passive: true }); }
  // 화면에 들어오면 .in
  const rev = all("[data-wip~=reveal]");
  if (rev.length) {
    if (rm || !("IntersectionObserver" in window)) rev.forEach((r) => r.classList.add("in"));
    else { const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" }); rev.forEach((r) => io.observe(r)); off.push(() => io.disconnect()); }
  }
  // 마우스 위치 → --mx, --my / 기울기 → --tx, --ty
  for (const el of all("[data-wip~=pointer], [data-wip~=tilt]")) {
    const set = (x: number, y: number) => { el.style.setProperty("--mx", x.toFixed(3)); el.style.setProperty("--my", y.toFixed(3)); el.style.setProperty("--tx", (x * 2 - 1).toFixed(3)); el.style.setProperty("--ty", (y * 2 - 1).toFixed(3)); };
    set(.5, .5);
    if (rm) continue;
    on(el, "pointermove", (e) => { const r = el.getBoundingClientRect(), p = e as PointerEvent; set(Math.min(1, Math.max(0, (p.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (p.clientY - r.top) / r.height))); });
    on(el, "pointerleave", () => set(.5, .5));
  }
  // 스크롤 진행 → --progress (data-scope="page"면 페이지 전체)
  const sc = all("[data-wip~=scroll]");
  if (sc.length) {
    const upd = () => sc.forEach((el) => {
      let p: number;
      if (el.dataset.scope === "page" || el === document.documentElement || el === document.body) p = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
      else { const r = el.getBoundingClientRect(); p = (innerHeight - r.top) / (innerHeight + r.height); }
      el.style.setProperty("--progress", (rm ? 1 : Math.min(1, Math.max(0, p))).toFixed(4));
    });
    upd(); on(window, "scroll", upd, { passive: true }); on(window, "resize", upd);
  }
  // 첫 방문 인트로: data-once="always|session|day", data-min="1.8s", data-skip
  for (const el of all("[data-wip~=intro]")) {
    const once = el.dataset.once || "day", key = `wip-intro:${el.id || "main"}`, today = new Date().toISOString().slice(0, 10);
    if (el.dataset.wipStarted) continue; // 이미 재생 중(화면이 다시 붙어도 이어서 끝낸다)
    const seen = once === "always" ? false : once === "session" ? sessionStorage.getItem(key) === "1" : store.get(key) === today;
    const finish = () => { el.classList.add("done"); el.setAttribute("aria-hidden", "true"); setTimeout(() => el.remove(), 700); };
    if (seen || rm) { el.remove(); continue; }
    try { if (once === "session") sessionStorage.setItem(key, "1"); else store.set(key, today); } catch { /* 저장 불가 */ }
    el.dataset.wipStarted = "1";
    el.classList.add("playing");
    const t = setTimeout(finish, ms(el.dataset.min, 1600)); // 화면 이동과 상관없이 끝까지(정리하지 않는다)
    if (el.hasAttribute("data-skip")) el.addEventListener("click", () => { clearTimeout(t); finish(); }, { once: true });
  }
  // 탭: [data-wip=tabs] 안의 [data-tab=이름] 버튼과 [data-panel=이름]
  for (const box of all("[data-wip~=tabs]")) {
    const btns = Array.from(box.querySelectorAll<HTMLElement>("[data-tab]")), panels = Array.from(box.querySelectorAll<HTMLElement>("[data-panel]"));
    const show = (n: string) => { btns.forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === n))); panels.forEach((p) => (p.hidden = p.dataset.panel !== n)); };
    if (btns[0]) show(btns.find((b) => b.getAttribute("aria-selected") === "true")?.dataset.tab ?? btns[0].dataset.tab!);
    btns.forEach((b) => { b.setAttribute("role", "tab"); on(b, "click", () => show(b.dataset.tab!)); });
  }
  // 접고 펴기: [data-wip=collapse][aria-controls=대상 id]
  for (const b of all("[data-wip~=collapse]")) {
    const t = document.getElementById(b.getAttribute("aria-controls") ?? "");
    if (!t) continue;
    b.setAttribute("aria-expanded", String(!t.hidden));
    on(b, "click", () => { t.hidden = !t.hidden; b.setAttribute("aria-expanded", String(!t.hidden)); });
  }
  // 그림이 다 오면 .is-loaded
  for (const img of Array.from(document.querySelectorAll<HTMLImageElement>("img:not(.is-loaded)"))) {
    if (img.complete && img.naturalWidth) img.classList.add("is-loaded");
    else on(img, "load", () => img.classList.add("is-loaded"), { once: true });
  }
  // 사이트 안 링크를 누르면 이동하는 동안 <html data-loading>
  on(document, "click", (e) => {
    const me = e as MouseEvent; if (me.defaultPrevented || me.button !== 0 || me.metaKey || me.ctrlKey || me.shiftKey) return;
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
    if (a && !a.target && a.origin === location.origin && a.pathname !== location.pathname) document.documentElement.setAttribute("data-loading", "");
  });
  on(window, "pageshow", () => document.documentElement.removeAttribute("data-loading"));
  return () => off.forEach((f) => f());
}

export function TemplateChrome() {
  const pathname = usePathname();
  const { nodes } = useChrome(pathname);
  const t = useT("public");
  useEffect(() => setup(pathname, (m) => t("shell.modeNow", { now: t(`shell.mode.${m}`) })), [pathname, t]);
  return <>{nodes}</>;
}
