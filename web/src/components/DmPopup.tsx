"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { DmThread } from "./DmThread";
import { useT } from "@/i18n/client";

type Row = { nick: string; last: string; at: string; unread: number; gone: boolean };

/** 어디서든 쪽지함 팝업 열기: openDm() 은 목록, openDm("닉네임") 은 그 사람과의 대화 */
export const openDm = (nick?: string) => window.dispatchEvent(new CustomEvent("dm:open", { detail: { nick } }));

/* 쪽지함 팝업. 화면 안에서 열려 지금 보던 글을 떠나지 않는다.
   /messages 로 가는 링크를 누르면(새 탭 열기 제외) 이 팝업이 대신 열린다. 주소로 바로 들어오면 /messages 화면이 그대로 보인다 */
export function DmPopup() {
  const t = useT("public");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [nick, setNick] = useState<string | null>(null);
  const [list, setList] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  const loadList = useCallback(async () => {
    setErr("");
    const r = await fetch("/api/messages", { cache: "no-store" });
    const j = await r.json().catch(() => ({ error: t("follow.couldntReadTheServer") }));
    if (r.status === 401) { router.push(`/login?next=${encodeURIComponent(location.pathname)}`); return; }
    if (!r.ok) { setErr(j.error ?? t("dmPopup.couldntLoadYourMessages")); return; }
    setList(j.list);
  }, [router, t]);
  const show = useCallback((n?: string | null) => {
    opener.current = document.activeElement;
    setNick(n || null); setOpen(true);
    if (!n) loadList();
  }, [loadList]);
  const close = useCallback(() => {
    setOpen(false); setNick(null);
    router.refresh(); // 머리말의 안 읽은 쪽지 숫자
    (opener.current as HTMLElement | null)?.focus?.();
  }, [router]);

  useEffect(() => {
    const onOpen = (e: Event) => show((e as CustomEvent<{ nick?: string }>).detail?.nick);
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank") return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin) return;
      const m = u.pathname.match(/^\/messages(?:\/([^/]+))?\/?$/);
      if (!m || location.pathname.startsWith("/messages")) return;
      e.preventDefault();
      show(m[1] ? decodeURIComponent(m[1]) : null);
    };
    window.addEventListener("dm:open", onOpen);
    document.addEventListener("click", onClick, true);
    return () => { window.removeEventListener("dm:open", onOpen); document.removeEventListener("click", onClick, true); };
  }, [show]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open) return null;
  return (
    <div className="dm-pop-wrap" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="dm-pop" role="dialog" aria-modal="true" aria-label={t("shell.dms")} tabIndex={-1} ref={panel}>
        <button type="button" className="dm-close" onClick={close} aria-label={t("dmPopup.closeMessages")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        {nick ? <DmThread key={nick} nick={nick} onBack={() => { setNick(null); loadList(); }} /> : (
          <div className="dm-view">
            <div className="dm-head"><h2>{t("shell.dms")}</h2></div>
            <div className="dm-body">
              {err ? <p className="err" role="alert">{err}</p> : !list ? <p className="hint">{t("dmThread.loading")}</p> : list.length ? (
                <ul className="dm-list">
                  {list.map((x, i) => (
                    <li key={`${x.nick}-${i}`} className={x.unread ? "unread" : ""}>
                      <button type="button" disabled={x.gone} onClick={() => setNick(x.nick)}>
                        <span className="c-av">{x.nick[0]}</span>
                        <span className="dm-l"><b>{x.nick}</b><span className="hint">{x.last}</span></span>
                        <span className="dm-r"><span className="num hint">{x.at}</span>{x.unread > 0 && <span className="dm-n num">{x.unread}</span>}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="hint dm-empty">{t("dmPopup.noMessagesYetSend")}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
