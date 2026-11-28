"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SetupBoard, SetupCat, SetupPlan } from "@/lib/setup";
import type { SiteType } from "@/lib/settings";
import { useT } from "@/i18n/client";

const TYPES: SiteType[] = ["blog", "community", "mixed"];
const WRITES = ["new", "member", "staff", "admin"] as const;

/* 설치 마법사: 1) 운영 형태 2) 만들 카테고리·게시판 3) 회원 규칙과 사용량 보내기 */
export function SetupWizard({ presets, defaults }: { presets: Record<SiteType, { cats: SetupCat[]; boards: SetupBoard[] }>; defaults: { name: string; operator: string; contact: string } }) {
  const tt = useT("admin");
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [type, setType] = useState<SiteType | null>(null);
  const [info, setInfo] = useState(defaults);
  const [cats, setCats] = useState<SetupCat[]>([]);
  const [boards, setBoards] = useState<SetupBoard[]>([]);
  const [promote, setPromote] = useState(true);
  const [telemetry, setTelemetry] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = (t: SiteType) => { setType(t); setCats(presets[t].cats.map((c) => ({ ...c }))); setBoards(presets[t].boards.map((b) => ({ ...b }))); };
  const hasBoards = boards.some((b) => b.on);

  async function finish() {
    if (!type) return;
    setBusy(true); setMsg(null);
    const plan: SetupPlan = { type, cats, boards, promote: hasBoards && promote, telemetry, site: info };
    const r = await fetch("/api/admin/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(plan) });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) { setMsg(j.error ?? tt("setupWizard.couldntFinishSetup")); return; }
    router.push("/admin/write");
    router.refresh();
  }

  return (
    <div className="setup">
      <p className="setup-step">{tt("setupWizard.step", { step })} / 3</p>
      {step === 1 && (
        <>
          <h1>{tt("setupWizard.tellUsAboutYour")}</h1>
          <div className="setup-info">
            <label className="field"><span>{tt("apiAdminBrand.siteName")}</span><input type="text" maxLength={30} value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} /></label>
            <div className="form-row">
              <label className="field"><span>{tt("apiAdminBrand.operatorName")}</span><input type="text" maxLength={30} value={info.operator} placeholder={tt("setupWizard.shownInTheFooter")} onChange={(e) => setInfo({ ...info, operator: e.target.value })} /></label>
              <label className="field"><span>{tt("setupWizard.contactEmail")}</span><input type="email" maxLength={120} value={info.contact} placeholder={tt("setupWizard.forPrivacyInquiries")} onChange={(e) => setInfo({ ...info, contact: e.target.value })} /></label>
            </div>
            <small className="hint">{tt("setupWizard.youCanChangeThese")}</small>
          </div>
          <h2 className="setup-h2">{tt("setupWizard.whatKindOfSite")}</h2>
          <p className="lead">{tt("setupWizard.wellCreateTheFirst")}</p>
          <div className="setup-types" role="radiogroup" aria-label={tt("setupWizard.siteType")}>
            {TYPES.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={type === k} className="setup-type" onClick={() => pick(k)}>
                <b>{tt(`wizard.type.${k}.name`)}</b><span>{tt(`wizard.type.${k}.desc`)}</span>
              </button>
            ))}
          </div>
          <div className="btn-row"><button type="button" className="btn solid" disabled={!type || !info.name.trim()} onClick={() => setStep(2)}>{tt("setupWizard.next")}</button></div>
        </>
      )}
      {step === 2 && (
        <>
          <h1>{tt("setupWizard.heresWhatWellCreate")}</h1>
          <p className="lead">{tt("setupWizard.youCanRenameThings")}</p>
          <h2>{tt("setupWizard.blogCategories")} <small className="hint">{tt("setupWizard.postsYouWrite")}</small></h2>
          <ul className="setup-list">
            {cats.map((c, i) => (
              <li key={c.id}>
                <label className="check"><input type="checkbox" checked={c.on} onChange={(e) => setCats(cats.map((x, k) => (k === i ? { ...x, on: e.target.checked } : x)))} /><span className="sr-only">{tt("setupWizard.create", { name: c.name })}</span></label>
                <input type="text" value={c.name} maxLength={30} aria-label={tt("setupWizard.categoryName")} onChange={(e) => setCats(cats.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
                <input type="text" value={c.id} maxLength={64} aria-label={tt("setupWizard.categoryAddress")} className="mono" onChange={(e) => setCats(cats.map((x, k) => (k === i ? { ...x, id: e.target.value.toLowerCase() } : x)))} />
                <span className="hint">{c.view === "gallery" ? tt("setupWizard.photoGrid") : tt("admin.postList")}</span>
              </li>
            ))}
          </ul>
          <h2>{tt("adminBoards.boards")} <small className="hint">{tt("setupWizard.postsWrittenByMembers")}</small></h2>
          <ul className="setup-list">
            {boards.map((b, i) => (
              <li key={b.id}>
                <label className="check"><input type="checkbox" checked={b.on} onChange={(e) => setBoards(boards.map((x, k) => (k === i ? { ...x, on: e.target.checked } : x)))} /><span className="sr-only">{tt("setupWizard.create", { name: b.name })}</span></label>
                <input type="text" value={b.name} maxLength={30} aria-label={tt("setupWizard.boardName")} onChange={(e) => setBoards(boards.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
                <input type="text" value={b.id} maxLength={64} aria-label={tt("setupWizard.boardAddress")} className="mono" onChange={(e) => setBoards(boards.map((x, k) => (k === i ? { ...x, id: e.target.value.toLowerCase() } : x)))} />
                <span className="hint">{tt("setupWizard.posting", { v: (WRITES as readonly string[]).includes(b.write) ? tt(`wizard.write.${b.write as (typeof WRITES)[number]}`) : b.write })}</span>
              </li>
            ))}
          </ul>
          <div className="btn-row"><button type="button" className="btn quiet" onClick={() => setStep(1)}>{tt("setupWizard.back")}</button><button type="button" className="btn solid" onClick={() => setStep(3)}>{tt("setupWizard.next")}</button></div>
        </>
      )}
      {step === 3 && (
        <>
          <h1>{tt("setupWizard.justTwoMoreThings")}</h1>
          {hasBoards && (
            <section className="field">
              <h2>{tt("setupWizard.automaticPromotionForNew")}</h2>
              <label className="check"><input type="checkbox" checked={promote} onChange={(e) => setPromote(e.target.checked)} />{tt("setupWizard.promoteNewcomersToMember")}</label>
              <p className="hint">{tt("setupWizard.youCanChangeThe")}</p>
            </section>
          )}
          <section className="field">
            <h2>{tt("setupWizard.sendUsage")}</h2>
            <label className="check"><input type="checkbox" checked={telemetry} onChange={(e) => setTelemetry(e.target.checked)} />{tt("backupAdmin.sendTheInstallAnd")}</label>
            <p className="hint">{tt("setupWizard.whatsSentARandom")}</p>
          </section>
          <div className="btn-row"><button type="button" className="btn quiet" disabled={busy} onClick={() => setStep(2)}>{tt("setupWizard.back")}</button><button type="button" className="btn solid" disabled={busy} onClick={finish}>{busy ? tt("mailSetup.creating") : tt("setupWizard.createSite")}</button></div>
        </>
      )}
      {msg && <p className="err" role="alert">{msg}</p>}
    </div>
  );
}
