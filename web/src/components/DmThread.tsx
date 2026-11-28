"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/client";

type Msg = { sk: string; mine: boolean; text: string; at: string; readAt: string | null };
type Data = { nick: string; closed: boolean; msgs: Msg[] };

/* 한 사람과 주고받은 쪽지와 보내기 칸. 쪽지함 팝업과 /messages/<닉네임> 화면이 같이 쓴다.
   열려 있는 동안 10초마다 새 쪽지와 읽음 표시를 다시 가져온다(열면 상대 쪽지는 읽음 처리) */
export function DmThread({ nick, onBack }: { nick: string; onBack?: () => void }) {
  const tt = useT("public");
  const [d, setD] = useState<Data | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => {
    const r = await fetch(`/api/messages?with=${encodeURIComponent(nick)}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({ error: tt("follow.couldntReadTheServer") }));
    if (!r.ok) { setErr(j.error ?? tt("dmThread.couldntLoadTheMessages")); return; }
    setD(j);
  }, [nick, tt]);
  useEffect(() => {
    let alive = true;
    const tick = () => { if (alive && document.visibilityState === "visible") load(); };
    tick();
    const t = setInterval(tick, 10000);
    return () => { alive = false; clearInterval(t); };
  }, [load]);
  const count = d?.msgs.length ?? 0;
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [count]);
  const send = async () => {
    if (!text.trim() || !d) return;
    setBusy(true); setErr("");
    const r = await fetch("/api/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: d.nick, text }) });
    const j = await r.json().catch(() => ({ error: tt("follow.couldntReadTheServer") }));
    setBusy(false);
    if (!r.ok) { setErr(j.error); return; }
    setText(""); load();
  };
  const name = d?.nick ?? nick;
  return (
    <div className="dm-view">
      <div className="dm-head">
        {onBack && <button type="button" className="dm-back" onClick={onBack} aria-label={tt("dmThread.backToMessages")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>{tt("shell.dms")}</button>}
        <h2>{name}</h2>
      </div>
      <div className="dm-thread" ref={box} aria-live="polite">
        {!d ? <p className="hint">{err || tt("dmThread.loading")}</p> : d.msgs.length ? d.msgs.map((m) => (
          <div key={m.sk} className={`dm-msg${m.mine ? " mine" : ""}`}>
            <p>{m.text}</p>
            <span className="num hint">{m.at}{m.mine && (m.readAt ? <span className="dm-read"> {tt("dmThread.read", { readAt: m.readAt })}</span> : <span className="dm-unread"> {tt("dmThread.unread")}</span>)}</span>
          </div>
        )) : <p className="hint">{tt("dmThread.sendTheFirstMessage")}</p>}
      </div>
      {d && (d.closed ? <p className="hint">{tt("dmThread.doesntAcceptMessages", { name })}</p> : (
        <form className="dm-send" noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>
          <textarea rows={2} maxLength={1000} value={text} placeholder={tt("dmThread.writeAMessageTo", { name })} aria-label={tt("dmThread.message")} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }} />
          <button type="submit" className="btn solid" disabled={busy || !text.trim()}>{busy ? tt("follow.sending") : tt("dmThread.send")}</button>
        </form>
      ))}
      {d && err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
