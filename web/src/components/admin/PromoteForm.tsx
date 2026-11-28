"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PromoteRule } from "@/lib/settings";
import { useT } from "@/i18n/client";

/* 새내기 → 정회원 자동 승급 규칙. 꺼 두어도 댓글 수와 첫 댓글 시각은 계속 쌓여서, 나중에 켜면 지난 활동까지 따진다. */
export function PromoteForm({ rule }: { rule: PromoteRule }) {
  const t = useT("admin");
  const router = useRouter();
  const [r, setR] = useState(rule);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setMsg(null);
    const res = await fetch("/api/admin/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ promote: r }) });
    const j = (await res.json().catch(() => ({ error: t("common.badResponse") }))) as { error?: string };
    setBusy(false);
    if (j.error) { setMsg({ text: j.error, err: true }); return; }
    setMsg({ text: r.on ? t("promoteForm.turnedOnOnceDays", { days: r.days, comments: r.comments }) : t("promoteForm.turnedOffChangeGrades") });
    router.refresh();
  };
  return (
    <form className="promote" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label className="check"><input type="checkbox" checked={r.on} onChange={(e) => setR({ ...r, on: e.target.checked })} />{t("promoteForm.automaticallyPromoteNewcomersTo")}</label>
      <div className="promote-rule" aria-disabled={!r.on}>
        <span>{t("promoteForm.fromTheDayOf")}</span>
        <input type="number" inputMode="numeric" min={0} max={365} value={r.days} onChange={(e) => setR({ ...r, days: Number(e.target.value) })} aria-label={t("promoteForm.daysRequiredAfterThe")} />
        <span>{t("promoteForm.daysLaterWith")}</span>
        <input type="number" inputMode="numeric" min={1} max={1000} value={r.comments} onChange={(e) => setR({ ...r, comments: Number(e.target.value) })} aria-label={t("promoteForm.commentsRequired")} />
        <span>{t("promoteForm.orMoreComments")}</span>
      </div>
      <div className="btn-row"><button type="submit" className="btn solid" disabled={busy}>{busy ? t("common.saving") : t("promoteForm.saveRule")}</button></div>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"} style={{ margin: 0 }}>{msg.text}</p>}
    </form>
  );
}
