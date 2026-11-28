"use client";

import { useState } from "react";
import { useT } from "@/i18n/client";

/* 내 정보 > 쪽지 받지 않기 */
export function DmToggle({ off: init }: { off: boolean }) {
  const t = useT("public");
  const [off, setOff] = useState(init);
  const [msg, setMsg] = useState("");
  return (
    <label className="check">
      <input type="checkbox" checked={off} onChange={async (e) => {
        const v = e.target.checked; setOff(v);
        const r = await fetch("/api/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "settings", off: v }) });
        setMsg(r.ok ? (v ? t("dmToggle.youWontReceiveMessages") : t("dmToggle.youllReceiveMessagesAgain")) : t("dmToggle.couldntSave"));
      }} />{t("dmToggle.dontReceiveMessages")} {msg && <span className="hint" role="status">· {msg}</span>}
    </label>
  );
}
