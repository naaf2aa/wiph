"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/client";

type Rel = { version: string; date?: string; notes: string[] };
type Dep = { state?: string; version?: string; step?: string; error?: string | null };

/* 관리 > 업데이트(원클릭 설치): 새 버전 바뀐 점 → 업데이트 → 단계 보기(3초마다). 틀이 바뀐 판은 AWS 콘솔 스택 업데이트 안내 */
export function UpdateAdmin({ current, latest, releases, needStack, stackLink, init }: { current: string; latest: string | null; releases: Rel[]; needStack: boolean; stackLink: string | null; init: Dep }) {
  const t = useT("admin");
  const [dep, setDep] = useState<Dep>(init);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const running = dep.state === "queued" || dep.state === "running";
  useEffect(() => {
    if (!running) return;
    timer.current = window.setInterval(async () => {
      const j = await fetch("/api/admin/update").then((r) => r.json()).catch(() => null);
      if (j?.deploy) setDep(j.deploy);
      if (j?.deploy?.state === "done") window.setTimeout(() => location.reload(), 4000);
    }, 3000);
    return () => window.clearInterval(timer.current);
  }, [running]);
  async function start() {
    if (!latest || !confirm(t("updateAdmin.updateToItTakes", { latest }))) return;
    setBusy(true); setErr("");
    const r = await fetch("/api/admin/update", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: latest }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.status === 409 && j.needStack) { setErr(t("updateAdmin.thisVersionAlsoChanges")); return; }
    if (!r.ok) { setErr(j.error ?? t("updateAdmin.couldntStart")); return; }
    setDep({ state: "queued", version: latest, step: t("updateAdmin.starting") });
  }
  return (
    <div className="update-admin">
      <section className="admin-box">
        <h2>{t("updateAdmin.version")}</h2>
        <p>{t("updateAdmin.now")} <b className="num">{current}</b>{latest && latest !== current ? <> {t("updateAdmin.newVersion")} <b className="num">{latest}</b></> : t("updateAdmin.thisIsTheLatest")}</p>
        {releases.map((r) => (
          <div key={r.version} className="un-rel">
            <h3>{r.version} {r.date && <small className="hint num">{r.date}</small>}</h3>
            <ul>{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        ))}
        {latest && latest !== current && !needStack && (
          <div className="btn-row">
            <button type="button" className="btn solid" disabled={busy || running} onClick={start}>{running ? t("updateAdmin.updating") : t("updateAdmin.updateTo", { latest })}</button>
          </div>
        )}
        {running && <p className="hint" role="status">{t("updateAdmin.thisScreenRefreshesWhen", { step: dep.step })}</p>}
        {dep.state === "done" && dep.version === current && <p className="hint" role="status">{t("updateAdmin.updatedTo", { current })}</p>}
        {dep.state === "error" && <p className="err" role="alert">{t("updateAdmin.couldntUpdate", { error: dep.error })}</p>}
        {err && <p className="err" role="alert">{err}</p>}
      </section>
      {needStack && latest && (
        <section className="admin-box">
          <h2>{t("updateAdmin.installTemplateUpdate")}</h2>
          <p className="hint">{t("updateAdmin.thisVersionAlsoChanges2")}</p>
          <ol className="steps">
            <li>{t("updateAdmin.openTheAwsConsole")}</li>
            <li>{t("updateAdmin.replaceExistingTemplateAlready")}</li>
            <li>{t("updateAdmin.dontChangeTheParameters")}</li>
            <li>{t("updateAdmin.whenTheStatusBecomes")}</li>
          </ol>
          {stackLink && <a className="btn solid" href={stackLink} target="_blank" rel="noopener noreferrer">{t("updateAdmin.updateInTheAws")}</a>}
        </section>
      )}
    </div>
  );
}
