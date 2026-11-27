"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "./Icon";

/* 읽기 목록에 넣기/빼기. 로그인하지 않았으면 로그인으로 안내한다. */
export function SaveButton({ itemKey, saved, loggedIn, loginHref }: { itemKey: string; saved: boolean; loggedIn: boolean; loginHref: string }) {
  const [on, setOn] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  if (!loggedIn) return <Link className="btn quiet" href={loginHref} title="로그인하면 읽기 목록에 넣을 수 있어요"><Icon name="bookmark" />저장</Link>;
  return (
    <span className="share">
      <button type="button" className={`btn quiet save-btn${on ? " on" : ""}`} aria-pressed={on} disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await fetch("/api/me/saved", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: itemKey, on: !on }) });
        const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
        setBusy(false);
        if (!r.ok) { setMsg(j.error); return; }
        setOn(j.on); setMsg(j.on ? "읽기 목록에 넣었어요." : "읽기 목록에서 뺐어요.");
        window.setTimeout(() => setMsg(""), 2400);
      }}><Icon name="bookmark" />{on ? "저장됨" : "저장"}</button>
      {msg && <span className="hint" role="status">{msg}{msg.startsWith("읽기 목록에 넣") && <> · <Link href="/me/saved">목록 보기</Link></>}</span>}
    </span>
  );
}
