"use client";

import { useRef, useState } from "react";
import { useT } from "@/i18n/client";

/* 관리 > 백업: 내려받기, 백업 파일로 되돌리기(워드프레스에서 옮긴 파일도 같은 형식). */
export function BackupAdmin({ telemetry, updateCheck }: { telemetry: boolean; updateCheck: boolean }) {
  const t = useT("admin");
  const [tele, setTele] = useState(telemetry);
  const [upd, setUpd] = useState(updateCheck);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [confirm, setConfirm] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function download() {
    setBusy(true); setMsg({ text: t("backupAdmin.creatingTheBackup") });
    try {
      const r = await fetch("/api/admin/backup");
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || t("backupAdmin.couldntCreateTheBackup")); }
      const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "backup.json";
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a"); a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMsg({ text: t("backupAdmin.downloaded", { name }) });
    } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy(false);
  }

  async function restore() {
    if (!file) return;
    setBusy(true); setConfirm(false); setMsg({ text: t("backupAdmin.uploadingTheFile") });
    try {
      const prep = await fetch("/api/admin/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "upload", size: file.size }) });
      const p = await prep.json();
      if (!prep.ok) throw new Error(p.error);
      const fd = new FormData();
      Object.entries(p.fields as Record<string, string>).forEach(([k, v]) => fd.append(k, v));
      fd.append("file", file);
      const up = await fetch(p.url, { method: "POST", body: fd });
      if (!up.ok) throw new Error(t("backupAdmin.couldntUploadTheFile"));
      setMsg({ text: t("backupAdmin.restoringThisTakesA") });
      const r = await fetch("/api/admin/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore", key: p.key }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setMsg({ text: `${t("backup.restored", { n: j.written })}${j.skipped ? t("backupAdmin.skippedItemsThatArent", { skipped: j.skipped }) : ""}` });
      setFile(null); if (input.current) input.current.value = "";
    } catch (e) { setMsg({ text: (e as Error).message || t("backupAdmin.couldntRestore"), err: true }); }
    setBusy(false);
  }

  return (
    <>
      <h1>{t("adminBackup.backup")}</h1>
      <p className="lead">{t("backupAdmin.downloadTheSitesContent")}</p>
      <section className="field admin-box">
        <h2>{t("backupAdmin.downloadBackup")}</h2>
        <p className="lead">{t("backupAdmin.downloadsPostsCommentsCategories")}</p>
        <div className="btn-row"><button type="button" className="btn solid" disabled={busy} onClick={download}>{t("backupAdmin.downloadBackup")}</button></div>
      </section>
      <section className="field admin-box">
        <h2>{t("backupAdmin.restoreFromBackup")}</h2>
        <p className="lead">{t("backupAdmin.writesTheBackupsContent")}</p>
        <input ref={input} type="file" accept="application/json,.json" disabled={busy} onChange={(e) => { setFile(e.target.files?.[0] ?? null); setConfirm(false); }} />
        {file && !confirm && <div className="btn-row"><button type="button" className="btn" disabled={busy} onClick={() => setConfirm(true)}>{t("backupAdmin.restore")}</button></div>}
        {file && confirm && (
          <span className="inline-confirm">
            {t("backupAdmin.overwriteWithTheContents", { name: file.name })}<button type="button" className="btn danger" disabled={busy} onClick={restore}>{t("backup.overwrite")}</button>
            <button type="button" className="btn quiet" onClick={() => setConfirm(false)}>{t("backup.cancel")}</button>
          </span>
        )}
      </section>
      <section className="field admin-box">
        <h2>{t("backupAdmin.connectionToTheMaker")}</h2>
        <label className="check"><input type="checkbox" checked={upd} disabled={busy} onChange={async (e) => {
          const on = e.target.checked; setUpd(on);
          const r = await fetch("/api/admin/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ updateCheck: on }) });
          setMsg(r.ok ? { text: on ? t("backupAdmin.turnedOnNewVersion") : t("backupAdmin.turnedOffNewVersion") } : { text: t("common.saveFail"), err: true });
        }} />{t("backupAdmin.showNewVersionsIn")}</label>
        <p className="hint">{t("backupAdmin.onceADayIt")}</p>
        <label className="check"><input type="checkbox" checked={tele} disabled={busy} onChange={async (e) => {
          const on = e.target.checked; setTele(on);
          const r = await fetch("/api/admin/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ telemetry: on }) });
          setMsg(r.ok ? { text: on ? t("backupAdmin.turnedOnUsageReports") : t("backupAdmin.turnedOffUsageReports") } : { text: t("common.saveFail"), err: true });
        }} />{t("backupAdmin.sendTheInstallAnd")}</label>
        <p className="hint">{t("backupAdmin.whatsSentARandom")}</p>
      </section>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
    </>
  );
}
