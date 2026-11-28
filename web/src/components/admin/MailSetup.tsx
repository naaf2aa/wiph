"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

type Rec = { name: string; type: string; value: string };
type St = { domain: string | null; production: boolean; review: string | null; reviewCase: string | null; quota: number | null; identity: boolean; verified: boolean; dkim: string | null; records: Rec[] };

function Copy({ v }: { v: string }) {
  const tt = useT("admin");
  const [ok, setOk] = useState(false);
  return <button type="button" className="btn quiet" onClick={() => navigator.clipboard?.writeText(v).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}>{ok ? tt("mailSetup.copied") : tt("domainAdmin.copy")}</button>;
}

/* 관리 > 구독 > 메일 보내기 준비(원클릭 설치). ① 도메인 연결 ② 도메인 인증(DKIM, CNAME 3개) ③ AWS 발송 승인 신청 ④ 시험·켜기(아래 설정 칸) */
export function MailSetup({ adminEmail }: { adminEmail: string }) {
  const tt = useT("admin");
  const [st, setSt] = useState<St | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [email, setEmail] = useState(adminEmail);
  const [volume, setVolume] = useState("50");
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/mail-setup"); const j = await r.json().catch(() => ({ error: tt("domainAdmin.couldntReadTheStatus") }));
    if (!r.ok) setErr(j.error ?? tt("domainAdmin.couldntReadTheStatus")); else { setSt(j); setErr(""); }
  }, [tt]);
  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);
  const post = async (body: Record<string, unknown>) => {
    setBusy(String(body.action)); setErr("");
    const r = await fetch("/api/admin/mail-setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: tt("common.badResponse") }));
    setBusy("");
    if (!r.ok) setErr(j.error ?? tt("domainAdmin.couldntCompleteThat")); else setSt(j);
  };
  if (!st) return <p className="hint">{err || tt("mailSetup.loadingTheSendingStatus")}</p>;
  const pending = st.review === "PENDING";
  return (
    <div className="ms">
      <ol className="ms-steps">
        <li className={st.domain ? "done" : ""}>
          <b>{tt("mailSetup.connectADomain")}</b>
          {st.domain ? <p className="hint">{rich(tt("mailSetup.emailsAreSentAs", { domain: st.domain }), { b: <b>{st.domain}</b> })}).</p>
            : <p className="hint">{rich(tt("mailSetup.emailsMustComeFrom"), { link: <Link href="/admin/site">{tt("mailSetup.adminSiteDomain")}</Link> })}</p>}
        </li>

        <li className={st.verified ? "done" : ""}>
          <b>{tt("subscribersAdmin.domainVerificationDkim")}</b>
          {!st.domain ? <p className="hint">{tt("mailSetup.youCanDoThis")}</p> : st.verified ? <p className="hint">{tt("mailSetup.verifiedRecipientsMailboxesCan")}</p> : !st.identity ? (
            <>
              <p className="hint">{tt("mailSetup.thisStepRegistersWith")}</p>
              <div className="btn-row"><button type="button" className="btn solid" disabled={!!busy} onClick={() => post({ action: "setup" })}>{busy === "setup" ? tt("mailSetup.creating") : tt("mailSetup.startDomainVerification")}</button></div>
            </>
          ) : (
            <>
              <p className="hint">{rich(tt("mailSetup.inTheDnsSettings"), { b: <b>{tt("mailSetup.n3CnameRecords")}</b> })}</p>
              <div className="dm-scroll"><table className="dm-table"><thead><tr><th>{tt("domainAdmin.type")}</th><th>{tt("domainAdmin.nameHost")}</th><th>{tt("domainAdmin.value")}</th></tr></thead><tbody>
                {st.records.map((r) => <tr key={r.name}><td>{r.type}</td><td><code>{r.name}</code> <Copy v={r.name} /></td><td><code>{r.value}</code> <Copy v={r.value} /></td></tr>)}
              </tbody></table></div>
              <ul className="ms-tips">
                <li>{rich(tt("mailSetup.ifYourProviderAdds"), { code: <code>._domainkey</code> })}<code>{st.records[0]?.name.replace(`.${st.domain}`, "")}</code></li>
                <li>{rich(tt("mailSetup.withCloudflareAddThem"), { b: <b>{tt("mailSetup.off")}</b> })}</li>
                <li>{tt("mailSetup.verificationUsuallyTakes10")} <b>{st.dkim === "PENDING" ? tt("mailSetup.waitingForVerification") : st.dkim === "FAILED" ? tt("mailSetup.failedPleaseCheckThe") : st.dkim ?? "-"}</b></li>
              </ul>
              <div className="btn-row"><button type="button" className="btn" disabled={!!busy} onClick={load}>{tt("domainAdmin.checkStatusAgain")}</button></div>
            </>
          )}
        </li>

        <li className={st.production ? "done" : ""}>
          <b>{tt("subscribersAdmin.awsSendingApproval")}</b>
          {st.production ? <p className="hint">{tt("mailSetup.approvedYouCanSend", { v: st.quota?.toLocaleString("ko-KR") ?? "-" })}</p> : pending ? (
            <div className="hint ms-wait">
              <p><b>{tt("mailSetup.requestedAwsIsReviewing")}</b>{tt("mailSetup.usuallyWithin24Hours")}</p>
              <p>{rich(tt("mailSetup.awsSometimesSendsFollow", { v: st.reviewCase ? ` ${st.reviewCase}` : "" }), { a: <a href="https://support.console.aws.amazon.com/support/home#/case/history" target="_blank" rel="noopener noreferrer">{tt("mailSetup.awsSupportCenter")}</a> })}</p>
              <div className="btn-row"><button type="button" className="btn" disabled={!!busy} onClick={load}>{tt("domainAdmin.checkStatusAgain")}</button></div>
            </div>
          ) : (
            <>
              <p className="hint">{tt("mailSetup.newAwsAccountsStart")}</p>
              {st.review === "DENIED" && <p className="err">{tt("mailSetup.theLastRequestWas")}</p>}
              <div className="form-row">
                <label className="field"><span>{tt("mailSetup.contactEmail")}</span><input type="email" value={email} placeholder="you@example.com" onChange={(e) => setEmail(e.target.value.trim())} /><small className="hint">{tt("mailSetup.theAddressAwsSends")}</small></label>
                <label className="field"><span>{tt("mailSetup.emailsPerDayEstimate")}</span><input type="number" min={1} max={10000} value={volume} onChange={(e) => setVolume(e.target.value)} /><small className="hint">{tt("mailSetup.aboutYourNumberOf")}</small></label>
              </div>
              <details className="ms-letter">
                <summary>{tt("mailSetup.seeTheRequestSent")}</summary>
                <p className="hint">{tt("mailSetup.summary", { domain: st.domain ?? tt("mailSetup.yourDomain"), n: volume || "50" })}</p>
              </details>
              <div className="btn-row"><button type="button" className="btn solid" disabled={!!busy || !st.domain || !email} onClick={() => post({ action: "request", email, volume: Number(volume) })}>{busy === "request" ? tt("mailSetup.requesting") : tt("mailSetup.requestSendingApproval")}</button></div>
              {!st.verified && st.domain && <p className="hint">{tt("mailSetup.youCanRequestBefore")}</p>}
            </>
          )}
        </li>

        <li className={st.verified && st.production ? "done" : ""}>
          <b>{tt("mailSetup.sendATestEmail")}</b>
          <p className="hint">{tt("mailSetup.afterTheTwoSteps")}</p>
        </li>
      </ol>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
