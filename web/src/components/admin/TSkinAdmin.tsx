"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Setting = { key: string; label: string; type: "color" | "select" | "text" | "toggle"; default?: string | boolean; options?: string[] };
type Skin = { id: string; name: string; version: string; ver: string; author?: string; description?: string; settings: Setting[]; templates: string[]; history: { ver: string; version: string; at: string }[]; uploadedAt: string; size: number };
type Problem = { file: string; line?: number; msg: string };

const ymd = (iso: string) => iso.slice(0, 10).replace(/-/g, ".");

/* 관리 > 사이트 > 템플릿 스킨: 올리기(zip) → 검사 → 미리보기 → 적용. 설정 값, 이전 판으로 되돌리기, 지우기 */
export function TSkinAdmin({ skins: init, values: initValues, active, preview: previewing }: { skins: Skin[]; values: Record<string, Record<string, string | boolean>>; active: string; preview: string | null }) {
  const router = useRouter();
  const [skins, setSkins] = useState(init);
  const [values, setValues] = useState(initValues);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [problems, setProblems] = useState<Problem[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const api = async (body: Record<string, unknown>) => {
    const r = await fetch("/api/admin/tskins", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    if (!r.ok) throw Object.assign(new Error(j.error ?? "처리하지 못했어요."), { problems: j.problems as Problem[] | undefined });
    return j;
  };
  const reload = async () => { const r = await fetch("/api/admin/tskins"); const j = await r.json().catch(() => null); if (j?.skins) setSkins(j.skins); router.refresh(); };
  async function upload(f: File) {
    if (!/\.zip$/i.test(f.name)) { setMsg({ text: "zip 파일을 골라 주세요.", err: true }); return; }
    setBusy("upload"); setMsg(null); setProblems(null);
    try {
      const p = await api({ action: "presign" });
      const fd = new FormData(); Object.entries(p.fields as Record<string, string>).forEach(([k, v]) => fd.append(k, v)); fd.append("file", f);
      const up = await fetch(p.url, { method: "POST", body: fd });
      if (!up.ok) throw new Error("올리지 못했어요. 20MB 아래인지 확인해 주세요.");
      setBusy("check");
      const j = await api({ action: "install", key: p.key });
      setMsg({ text: `'${j.meta.name}' ${j.meta.version}을 올렸어요. 미리보기로 확인한 뒤 적용해 주세요.` });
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
    if (!r.ok) { setMsg({ text: j.error ?? "바꾸지 못했어요.", err: true }); return; }
    await fetch("/api/admin/tskins", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "preview", skin: null }) });
    setMsg({ text: ok }); router.refresh();
  };
  const preview = async (skin: string) => { await act(`preview:${skin}`, { action: "preview", skin }, "미리보기를 켰어요. 이 브라우저에서만 1시간 동안 이 스킨으로 보여요."); window.open("/", "_blank", "noopener"); };

  return (
    <section className="admin-box tskin-admin">
      <h2>템플릿 스킨</h2>
      <p className="hint">Liquid 템플릿과 CSS로 만든 스킨을 zip으로 올려요. 스크립트는 받지 않고, 올릴 때 검사해서 문제가 있으면 줄 번호와 함께 알려 줘요. 만드는 방법은 견본 스킨 안의 README.md에 있어요.</p>
      {previewing && (
        <div className="tskin-previewing" role="status">
          <span>이 브라우저에서 <b>{skins.find((s) => `t:${s.id}` === previewing)?.name ?? previewing}</b> 스킨을 미리보는 중이에요. 방문자에게는 지금 스킨이 그대로 보여요.</span>
          <button type="button" className="btn" disabled={!!busy} onClick={() => act("preview-off", { action: "preview", skin: null }, "미리보기를 껐어요.")}>미리보기 끄기</button>
        </div>
      )}
      <div className="tskin-up">
        <label className="btn solid">{busy === "upload" ? "올리는 중…" : busy === "check" ? "검사하는 중…" : "스킨 올리기(zip)"}<input type="file" accept=".zip,application/zip" hidden disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label>
        <a className="btn" href="/api/admin/tskins/sample?name=basic" download>견본: 기본</a>
        <a className="btn" href="/api/admin/tskins/sample?name=signal" download>견본: 시그널(움직임)</a>
      </div>
      {problems && problems.length > 0 && (
        <div className="tskin-problems" role="alert">
          <b>고칠 곳 {problems.length}개</b>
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
                    <b>{s.name}</b> <span className="hint num">{s.version} · {ymd(s.uploadedAt)}{s.author ? ` · ${s.author}` : ""}</span>{on && <span className="tskin-on">쓰는 중</span>}
                    {s.description && <p className="hint">{s.description}</p>}
                    <p className="hint">화면: {["layout", ...s.templates.filter((t) => t !== "layout")].join(", ")}</p>
                  </div>
                  <div className="tskin-acts">
                    <button type="button" className="btn" disabled={!!busy} onClick={() => preview(key)}>미리보기</button>
                    {on ? <button type="button" className="btn" disabled={!!busy} onClick={() => apply("default", "기본 스킨으로 돌렸어요.")}>기본 스킨으로</button>
                      : <button type="button" className="btn solid" disabled={!!busy} onClick={() => apply(key, `'${s.name}' 스킨을 적용했어요.`)}>적용</button>}
                    <button type="button" className="btn quiet" aria-expanded={openId === s.id} onClick={() => setOpenId(openId === s.id ? null : s.id)}>설정·기록</button>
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
                        <div><button type="button" className="btn solid" disabled={!!busy} onClick={() => act(`values:${s.id}`, { action: "values", id: s.id, values: values[s.id] ?? {} }, "스킨 설정을 저장했어요.")}>설정 저장</button></div>
                      </div>
                    )}
                    <div className="tskin-hist">
                      <span className="hint">올린 기록</span>
                      <ul>{s.history.map((h) => <li key={h.ver}><span className="num">{h.version} · {ymd(h.at)}</span>{h.ver === s.ver ? <span className="hint">지금 판</span> : <button type="button" className="btn quiet" disabled={!!busy} onClick={() => act(`rb:${h.ver}`, { action: "rollback", id: s.id, ver: h.ver }, `${h.version} 판으로 되돌렸어요.`)}>이 판으로 되돌리기</button>}</li>)}</ul>
                    </div>
                    <button type="button" className="btn quiet danger-text" disabled={!!busy} onClick={() => { if (confirm(`'${s.name}' 스킨을 지울까요? 쓰는 중이면 기본 스킨으로 돌아가요.`)) act(`rm:${s.id}`, { action: "remove", id: s.id }, "스킨을 지웠어요."); }}>스킨 지우기</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : <p className="hint">아직 올린 템플릿 스킨이 없어요. 견본을 내려받아 고쳐서 올려 보세요.</p>}
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
    </section>
  );
}
