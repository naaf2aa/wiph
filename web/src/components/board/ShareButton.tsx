"use client";

import { useState } from "react";
import { Icon } from "../Icon";
import { useT } from "@/i18n/client";

/* 공유: 휴대폰 등 공유 창이 있으면 그걸 열고, 없으면 주소를 복사한다 */
export function ShareButton({ title }: { title: string }) {
  const t = useT("public");
  const [msg, setMsg] = useState("");
  return (
    <span className="share">
      <button type="button" className="btn quiet" onClick={async () => {
        const url = location.href.split("#")[0];
        const nav = navigator as Navigator & { share?: (d: { title: string; url: string }) => Promise<void> };
        if (nav.share) { try { await nav.share({ title, url }); return; } catch { /* 취소하면 복사로 넘어가지 않는다 */ return; } }
        try { await navigator.clipboard.writeText(url); setMsg(t("shareButton.copiedTheAddress")); } catch { setMsg(url); }
        window.setTimeout(() => setMsg(""), 2400);
      }}><Icon name="copy" />{t("shareButton.share")}</button>
      {msg && <span className="hint" role="status">{msg}</span>}
    </span>
  );
}
