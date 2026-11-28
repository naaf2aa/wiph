"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ModSettings } from "@/lib/moderation";
import { useT } from "@/i18n/client";

/* 관리 > 신고 > 자동 걸러내기 */
export function ModerationForm({ init }: { init: ModSettings }) {
  const t = useT("admin");
  const router = useRouter();
  const [m, setM] = useState({ ...init, words: init.words.join("\n") });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  return (
    <form className="form-grid mod-form" noValidate onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setMsg(null);
      const r = await fetch("/api/admin/moderation", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(m) });
      const j = await r.json().catch(() => ({ error: t("common.badResponse") }));
      setBusy(false);
      setMsg(r.ok ? { text: t("moderationForm.savedBannedWords", { n: j.count }) } : { text: j.error, err: true }); if (r.ok) router.refresh();
    }}>
      <label className="check"><input type="checkbox" checked={m.on} onChange={(e) => setM({ ...m, on: e.target.checked })} />{t("moderationForm.useAutomaticFiltersBoard")}</label>
      <label className="field"><span>{t("moderationForm.bannedWords")}</span>
        <textarea rows={5} value={m.words} disabled={!m.on} placeholder={t("moderationForm.onePerLineAt")} onChange={(e) => setM({ ...m, words: e.target.value })} />
        <small className="hint">{t("moderationForm.spacesAndSymbolsAre")}</small>
      </label>
      <div className="form-row">
        <label className="field"><span>{t("moderationForm.newcomerLinks")}</span>
          <select value={m.newLinks} disabled={!m.on} onChange={(e) => setM({ ...m, newLinks: Number(e.target.value) })}>
            <option value={0}>{t("moderationForm.notAllowed")}</option><option value={1}>{t("moderationForm.upTo1Per")}</option><option value={2}>{t("moderationForm.upTo2")}</option><option value={3}>{t("moderationForm.upTo3")}</option><option value={5}>{t("moderationForm.upTo5")}</option><option value={-1}>{t("moderationForm.noLimit")}</option>
          </select>
          <small className="hint">{t("moderationForm.mostSpamComesFrom")}</small>
        </label>
        <div className="field"><span>{t("moderationForm.flooding")}</span>
          <label className="check"><input type="checkbox" checked={m.dup} disabled={!m.on} onChange={(e) => setM({ ...m, dup: e.target.checked })} />{t("moderationForm.preventPostingTheSame")}</label>
        </div>
      </div>
      <div className="btn-row"><button type="submit" className="btn solid" disabled={busy}>{busy ? t("common.saving") : t("common.save")}</button>{msg && <span className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</span>}</div>
    </form>
  );
}
