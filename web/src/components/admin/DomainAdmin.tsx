"use client";

import { useCallback, useEffect, useState } from "react";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

type Rec = { name: string; type: string; value: string };
type St = { active: string | null; pending: string | null; applying?: string | null; lastError?: string | null; target: string | null; cert: string | null; records: Rec[]; stack: string | null; error?: string };
const CERT = ["PENDING_VALIDATION", "ISSUED", "FAILED", "VALIDATION_TIMED_OUT"] as const;

/* 관리 > 사이트 > 도메인(원클릭 설치): ① 도메인 넣기 → ② DNS 레코드 두 개 넣기 → ③ 연결 → ④ 새 주소로 로그인 넘기기 */
export function DomainAdmin() {
  const tt = useT("admin");
  const [st, setSt] = useState<St | null>(null);
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/domain"); const j = await r.json().catch(() => ({ error: tt("domainAdmin.couldntReadTheStatus") }));
    if (!r.ok) setErr(j.error ?? tt("domainAdmin.couldntReadTheStatus")); else setSt(j);
  }, [tt]);
  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);
  const applying = !!st?.applying;
  useEffect(() => { if (!applying) return; const t = window.setInterval(load, 10000); return () => window.clearInterval(t); }, [applying, load]);
  const post = async (body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    const r = await fetch("/api/admin/domain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: tt("common.badResponse") }));
    setBusy(false);
    if (!r.ok) { setErr(j.error ?? tt("domainAdmin.couldntCompleteThat")); return null; }
    return j;
  };
  const copy = (v: string) => navigator.clipboard?.writeText(v);
  if (!st) return <section className="admin-box"><h2>{tt("domainAdmin.domain")}</h2><p className="hint">{err || tt("domainAdmin.loading")}</p></section>;
  const recs: Rec[] = st.pending ? [...st.records.map((r) => ({ ...r, why: tt("domainAdmin.certificateCheck") })), { name: st.pending, type: "CNAME", value: st.target ?? "", why: tt("domainAdmin.siteAddress") }] as (Rec & { why: string })[] : [];
  return (
    <section className="admin-box domain-admin">
      <h2>{tt("domainAdmin.domain")}</h2>
      <p className="hint">{tt("domainAdmin.currentAddress")} <b>{st.active ?? st.target}</b>{!st.active && tt("domainAdmin.cloudfrontDefaultAddress")}</p>
      {applying && <p className="banner" role="status"><span>{tt("domainAdmin.connecting1020Minutes", { applying: st.applying, stack: st.stack })}</span></p>}
      {st.lastError && !applying && <p className="err" role="alert">{tt("domainAdmin.theLastConnectionWas", { lastError: st.lastError })}</p>}
      {st.active && !applying && (
        <div className="dm-done">
          <p>{rich(tt("domainAdmin.connectedTheDomainPasskeys"), { b: <b>{st.active}</b> })}</p>
          <button type="button" className="btn solid" disabled={busy} onClick={async () => { const j = await post({ action: "transfer" }); if (j?.token) location.href = `https://${st.active}/api/auth/transfer?t=${j.token}`; }}>{tt("domainAdmin.goToTheNew")}</button>
        </div>
      )}
      {!applying && (
        <>
          <div className="dm-ask">
            <label className="field"><span>{st.active ? tt("domainAdmin.switchToAnotherDomain") : tt("domainAdmin.domainToUse")}</span><input type="text" inputMode="url" placeholder="blog.example.com" value={domain} onChange={(e) => setDomain(e.target.value.trim().toLowerCase())} /></label>
            <button type="button" className="btn" disabled={busy || domain.length < 4} onClick={async () => { const j = await post({ action: "request", domain }); if (j) setSt(j); }}>{tt("domainAdmin.requestCertificate")}</button>
          </div>
          <p className="hint">{rich(tt("domainAdmin.manyProvidersCantAdd"), { b: <b>blog.example.com</b>, b2: <b>www.example.com</b> })}</p>
        </>
      )}
      {st.pending && !applying && (
        <div className="dm-recs">
          <p>{tt("domainAdmin.addTheTwoRecords")} <b>{(CERT as readonly string[]).includes(st.cert ?? "") ? tt(`domain.cert.${st.cert as (typeof CERT)[number]}`) : st.cert ?? tt("domainAdmin.checking")}</b></p>
          <div className="dm-scroll"><table className="dm-table"><thead><tr><th>{tt("domainAdmin.purpose")}</th><th>{tt("domainAdmin.type")}</th><th>{tt("domainAdmin.nameHost")}</th><th>{tt("domainAdmin.value")}</th></tr></thead><tbody>
            {recs.map((r) => (
              <tr key={r.name}><td>{(r as Rec & { why: string }).why}</td><td>{r.type}</td>
                <td><code>{r.name}</code> <button type="button" className="btn quiet" onClick={() => copy(r.name)}>{tt("domainAdmin.copy")}</button></td>
                <td><code>{r.value}</code> <button type="button" className="btn quiet" onClick={() => copy(r.value)}>{tt("domainAdmin.copy")}</button></td></tr>
            ))}
          </tbody></table></div>
          <p className="hint">{tt("domainAdmin.ifYourProviderAdds")}</p>
          <div className="btn-row">
            <button type="button" className="btn" disabled={busy} onClick={load}>{tt("domainAdmin.checkStatusAgain")}</button>
            <button type="button" className="btn solid" disabled={busy || st.cert !== "ISSUED"} onClick={async () => { if (await post({ action: "apply" })) await load(); }}>{tt("domainAdmin.connect")}</button>
          </div>
        </div>
      )}
      {err && <p className="err" role="alert">{err}</p>}
    </section>
  );
}
