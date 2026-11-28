"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

type Setting = { key: string; label: string; type: "color" | "select" | "text" | "toggle"; default?: string | boolean; options?: string[] };
type Skin = { id: string; name: string; version: string; ver: string; author?: string; description?: string; settings: Setting[]; templates: string[]; history: { ver: string; version: string; at: string }[]; uploadedAt: string; size: number };
type Problem = { file: string; line?: number; msg: string };

const ymd = (iso: string) => iso.slice(0, 10).replace(/-/g, ".");

/* 관리 > 사이트 > 템플릿 스킨: 올리기(zip) → 검사 → 미리보기 → 적용. 설정 값, 이전 판으로 되돌리기, 지우기 */
export function TSkinAdmin({ skins: init, values: initValues, active, preview: previewing }: { skins: Skin[]; values: Record<string, Record<string, string | boolean>>; active: string; preview: string | null }) {
  const tt = useT("admin");
  const router = useRouter();
  const [skins, setSkins] = useState(init);
  const [values, setValues] = useState(initValues);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [problems, setProblems] = useState<Problem[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const api = async (body: Record<string, unknown>) => {
    const r = await fetch("/api/admin/tskins", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: tt("common.badResponse") }));
    if (!r.ok) throw Object.assign(new Error(j.error ?? tt("tSkinAdmin.couldntCompleteThat")), { problems: j.problems as Problem[] | undefined });
    return j;
  };
  const reload = async () => { const r = await fetch("/api/admin/tskins"); const j = await r.json().catch(() => null); if (j?.skins) setSkins(j.skins); router.refresh(); };
  async function upload(f: File) {
    if (!/\.zip$/i.test(f.name)) { setMsg({ text: tt("tSkinAdmin.chooseAZipFile"), err: true }); return; }
    setBusy("upload"); setMsg(null); setProblems(null);
    try {
      const p = await api({ action: "presign" });
      const fd = new FormData(); Object.entries(p.fields as Record<string, string>).forEach(([k, v]) => fd.append(k, v)); fd.append("file", f);
      const up = await fetch(p.url, { method: "POST", body: fd });
      if (!up.ok) throw new Error(tt("tSkinAdmin.couldntUploadCheckThat"));
      setBusy("check");
      const j = await api({ action: "install", key: p.key });
      setMsg({ text: tt("tSkinAdmin.uploadedCheckItWith", { name: j.meta.name, version: j.meta.version }) });
      await reload();
    } catch (e) {
      const err = e as Error & { problems?: Problem[] };
      setMsg({ text: err.message, err: true }); if (err.problems) setProblems(err.problems);
    }
    setBusy(null);
  }
  const act = async (key: string, body: Record<string, unknown>, ok: string, after?: () => void) => {
    setBusy(key); setMsg(null);
    try { await api(body); setMsg({ text: ok }); after?.(); await reload(); } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy(null);
  };
  const apply = async (skin: string, ok: string) => {
    setBusy(`apply:${skin}`); setMsg(null);
    const r = await fetch("/api/admin/brand", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ skin }) });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) { setMsg({ text: j.error ?? tt("tSkinAdmin.couldntChangeIt"), err: true }); return; }
    await fetch("/api/admin/tskins", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "preview", skin: null }) });
    setMsg({ text: ok }); router.refresh();
  };
  const preview = async (skin: string) => { await act(`preview:${skin}`, { action: "preview", skin }, tt("tSkinAdmin.previewIsOnOnly")); window.open("/", "_blank", "noopener"); };

  return (
    <section className="admin-box tskin-admin">
      <h2>{tt("tSkinAdmin.templateSkins")}</h2>
      <p className="hint">{tt("tSkinAdmin.uploadSkinsMadeWith")}</p>
      {previewing && (
        <div className="tskin-previewing" role="status">
          <span>{rich(tt("tSkinAdmin.previewingTheSkinIn"), { b: <b>{skins.find((s) => `t:${s.id}` === previewing)?.name ?? previewing}</b> })}</span>
          <button type="button" className="btn" disabled={!!busy} onClick={() => act("preview-off", { action: "preview", skin: null }, tt("tSkinAdmin.turnedOffPreview"))}>{tt("tSkinAdmin.turnOffPreview")}</button>
        </div>
      )}
      <div className="tskin-up">
        <label className="btn solid">{busy === "upload" ? tt("noticesAdmin.posting") : busy === "check" ? tt("tSkinAdmin.checking") : tt("tSkinAdmin.uploadSkinZip")}<input type="file" accept=".zip,application/zip" hidden disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label>
        <a className="btn" href="/api/admin/tskins/sample?name=basic" download>{tt("tSkinAdmin.sampleBasic")}</a>
        <a className="btn" href="/api/admin/tskins/sample?name=signal" download>{tt("tSkinAdmin.sampleSignalMotion")}</a>
      </div>
      {problems && problems.length > 0 && (
        <div className="tskin-problems" role="alert">
          <b>{tt("tSkinAdmin.thingsToFix", { n: problems.length })}</b>
          <ul>{problems.map((p, i) => <li key={i}><code>{p.file}{p.line ? `:${p.line}` : ""}</code> {p.msg}</li>)}</ul>
        </div>
      )}
      {skins.length > 0 ? (
        <ul className="tskin-list">
          {skins.map((s) => {
            const key = `t:${s.id}`, on = active === key, v = values[s.id] ?? {};
            return (
              <li key={s.id} className={on ? "on" : undefined}>
                <div className="tskin-row">
                  <div className="tskin-info">
                    <b>{s.name}</b> <span className="hint num">{s.version} · {ymd(s.uploadedAt)}{s.author ? ` · ${s.author}` : ""}</span>{on && <span className="tskin-on">{tt("tSkinAdmin.inUse")}</span>}
                    {s.description && <p className="hint">{s.description}</p>}
                    <p className="hint">{tt("tSkinAdmin.screens", { v: ["layout", ...s.templates.filter((t) => t !== "layout")].join(", ") })}</p>
                  </div>
                  <div className="tskin-acts">
                    <button type="button" className="btn" disabled={!!busy} onClick={() => preview(key)}>{tt("tSkinAdmin.preview")}</button>
                    {on ? <button type="button" className="btn" disabled={!!busy} onClick={() => apply("default", tt("tSkinAdmin.switchedBackToThe"))}>{tt("tSkinAdmin.useDefaultSkin")}</button>
                      : <button type="button" className="btn solid" disabled={!!busy} onClick={() => apply(key, tt("tSkinAdmin.appliedTheSkin", { name: s.name }))}>{tt("tSkinAdmin.apply")}</button>}
                    <button type="button" className="btn quiet" aria-expanded={openId === s.id} onClick={() => setOpenId(openId === s.id ? null : s.id)}>{tt("tSkinAdmin.settingsHistory")}</button>
                  </div>
                </div>
                {openId === s.id && (
                  <div className="tskin-more">
                    {s.settings.length > 0 && (
                      <div className="tskin-settings">
                        {s.settings.map((d) => {
                          const cur = v[d.key] ?? d.default ?? (d.type === "toggle" ? false : "");
                          const set = (x: string | boolean) => setValues({ ...values, [s.id]: { ...v, [d.key]: x } });
                          return (
                            <label key={d.key} className={d.type === "toggle" ? "check" : "field"}>
                              {d.type === "toggle" ? <><input type="checkbox" checked={!!cur} onChange={(e) => set(e.target.checked)} />{d.label}</> : <>
                                <span>{d.label}</span>
                                {d.type === "color" ? <input type="color" value={String(cur || "#000000")} onChange={(e) => set(e.target.value)} />
                                  : d.type === "select" ? <select value={String(cur)} onChange={(e) => set(e.target.value)}>{d.options?.map((o) => <option key={o} value={o}>{o}</option>)}</select>
                                  : <input type="text" value={String(cur)} maxLength={200} onChange={(e) => set(e.target.value)} />}
                              </>}
                            </label>
                          );
                        })}
                        <div><button type="button" className="btn solid" disabled={!!busy} onClick={() => act(`values:${s.id}`, { action: "values", id: s.id, values: values[s.id] ?? {} }, tt("tSkinAdmin.savedTheSkinSettings"))}>{tt("tSkinAdmin.saveSettings")}</button></div>
                      </div>
                    )}
                    <div className="tskin-hist">
                      <span className="hint">{tt("tSkinAdmin.uploadHistory")}</span>
                      <ul>{s.history.map((h) => <li key={h.ver}><span className="num">{h.version} · {ymd(h.at)}</span>{h.ver === s.ver ? <span className="hint">{tt("tSkinAdmin.currentVersion")}</span> : <button type="button" className="btn quiet" disabled={!!busy} onClick={() => act(`rb:${h.ver}`, { action: "rollback", id: s.id, ver: h.ver }, tt("tSkinAdmin.rolledBackToVersion", { version: h.version }))}>{tt("tSkinAdmin.rollBackToThis")}</button>}</li>)}</ul>
                    </div>
                    <button type="button" className="btn quiet danger-text" disabled={!!busy} onClick={() => { if (confirm(tt("tSkinAdmin.deleteTheSkinIf", { name: s.name }))) act(`rm:${s.id}`, { action: "remove", id: s.id }, tt("tSkinAdmin.deletedTheSkin")); }}>{tt("tSkinAdmin.deleteSkin")}</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : <p className="hint">{tt("tSkinAdmin.noTemplateSkinsUploaded")}</p>}
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
    </section>
  );
}
