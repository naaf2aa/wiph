"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "./Icon";
import { useT } from "@/i18n/client";

/* 읽기 목록에 넣기/빼기. 로그인하지 않았으면 로그인으로 안내한다. */
export function SaveButton({ itemKey, saved, loggedIn, loginHref }: { itemKey: string; saved: boolean; loggedIn: boolean; loginHref: string }) {
  const t = useT("public");
  const [on, setOn] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  if (!loggedIn) return <Link className="btn quiet" href={loginHref} title={t("saveButton.logInToAdd")}><Icon name="bookmark" />{t("saveButton.save")}</Link>;
  return (
    <span className="share">
      <button type="button" className={`btn quiet save-btn${on ? " on" : ""}`} aria-pressed={on} disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await fetch("/api/me/saved", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: itemKey, on: !on }) });
        const j = await r.json().catch(() => ({ error: t("auth.badResponse") }));
        setBusy(false);
        if (!r.ok) { setMsg(j.error); return; }
        setOn(j.on); setMsg(j.on ? t("saveButton.addedToYourReading") : t("saveButton.removedFromYourReading"));
        window.setTimeout(() => setMsg(""), 2400);
      }}><Icon name="bookmark" />{on ? t("saveButton.saved") : t("saveButton.save")}</button>
      {msg && <span className="hint" role="status">{msg}{msg === t("saveButton.addedToYourReading") && <> · <Link href="/me/saved">{t("saveButton.viewList")}</Link></>}</span>}
    </span>
  );
}
