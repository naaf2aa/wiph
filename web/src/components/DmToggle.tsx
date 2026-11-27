"use client";

import { useState } from "react";

/* 내 정보 > 쪽지 받지 않기 */
export function DmToggle({ off: init }: { off: boolean }) {
  const [off, setOff] = useState(init);
  const [msg, setMsg] = useState("");
  return (
    <label className="check">
      <input type="checkbox" checked={off} onChange={async (e) => {
        const v = e.target.checked; setOff(v);
        const r = await fetch("/api/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "settings", off: v }) });
        setMsg(r.ok ? (v ? "이제 쪽지를 받지 않아요(운영진 쪽지는 받아요)." : "다시 쪽지를 받아요.") : "저장하지 못했어요.");
      }} />쪽지 받지 않기 {msg && <span className="hint" role="status">· {msg}</span>}
    </label>
  );
}
