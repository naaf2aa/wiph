"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MailSetup } from "./MailSetup";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

type Status = { production: boolean; verified: boolean; dkim: string; quota?: number; sent24?: number; error?: string };

/* 관리 > 구독: 구독자 수, 이메일 발송 준비 상태(도메인 인증, AWS 승인), 켜기, 시험 메일 */
export function SubscribersAdmin({ init, status, domain, counts, adminEmail, oneClick = false, docker = false }: { init: { on: boolean; from: string }; status: Status; domain: string; counts: { mails: number; pushes: number }; adminEmail: string; oneClick?: boolean; docker?: boolean }) {
  const t = useT("admin");
  const router = useRouter();
  const [s, setS] = useState(init);
  const [busy, setBusy] = useState("");
  const [testTo, setTestTo] = useState(adminEmail);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const call = async (body: Record<string, unknown>, ok: (j: { to?: string }) => string) => {
    setBusy(String(body.action ?? "save")); setMsg(null);
    const r = await fetch("/api/admin/mail", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: t("common.badResponse") }));
    setBusy("");
    if (!r.ok) { setMsg({ text: j.error, err: true }); return; }
    setMsg({ text: ok(j) }); router.refresh();
  };
  const ready = status.verified && status.production;
  const step = (ok: boolean, title: string, body: React.ReactNode) => (
    <li className={ok ? "done" : ""}><b>{ok ? "✓ " : ""}{title}</b><div className="hint">{body}</div></li>
  );
  return (
    <div className="seo-admin">
      <section className="seo-sec" aria-labelledby="subCount">
        <h2 id="subCount">{t("subscribersAdmin.subscribers")}</h2>
        <div className="sub-counts">
          <div><b className="num">{counts.pushes.toLocaleString("ko-KR")}</b><span>{t("subscribersAdmin.webPushDevices")}</span></div>
          <div><b className="num">{counts.mails.toLocaleString("ko-KR")}</b><span>{t("subscribersAdmin.emailConfirmed")}</span></div>
        </div>
        <p className="hint">{t("subscribersAdmin.webPushNeedsNo")}</p>
      </section>

      <section className="seo-sec" aria-labelledby="mailSteps">
        <h2 id="mailSteps">{t("subscribersAdmin.emailSendingSetup")}</h2>
        {oneClick ? <MailSetup adminEmail={adminEmail} /> : <>
        {status.error && <p className="err">{t("subscribersAdmin.couldntReadTheSending", { error: status.error })}</p>}
        {docker ? <ol className="mail-steps">
          {step(status.verified, t("subscribersAdmin.smtpServer"), status.verified ? t("subscribersAdmin.smtpReady") : rich(t("subscribersAdmin.smtpHow"), { code: <code>SMTP_URL</code>, code2: <code>docker compose up -d</code> }))}
          {step(s.on && ready, t("subscribersAdmin.turnOnEmailSubscriptions"), t("subscribersAdmin.whenOnAnEmail"))}
        </ol> : <ol className="mail-steps">
          {step(status.verified, t("subscribersAdmin.domainVerificationDkim"), status.verified ? t("subscribersAdmin.youCanSendAs", { domain }) : <>{rich(t("subscribersAdmin.theDomainNeeds3", { dkim: status.dkim }), { code: <code>terraform output mail_dkim_records</code> })}</>)}
          {step(status.production, t("subscribersAdmin.awsSendingApproval"), status.production ? t("subscribersAdmin.approvedYouCanSend", { v: status.quota?.toLocaleString("ko-KR") ?? "-", v2: status.sent24 ?? 0 }) : <>{rich(t("subscribersAdmin.atFirstItsA"), { b: <b>{t("subscribersAdmin.productionAccessRequest")}</b> })}</>)}
          {step(s.on && ready, t("subscribersAdmin.turnOnEmailSubscriptions"), t("subscribersAdmin.whenOnAnEmail"))}
        </ol>}</>}
      </section>

      <section className="seo-sec" aria-labelledby="mailSet">
        <h2 id="mailSet">{t("adsAdmin.settings")}</h2>
        <label className="field"><span>{t("subscribersAdmin.sendingAddress")}</span>
          <div className="mail-from"><input type="text" value={s.from} spellCheck={false} onChange={(e) => setS({ ...s, from: e.target.value.toLowerCase() })} /><span>@{domain}</span></div>
          <small className="hint">{t("subscribersAdmin.theAddressShownIn")}</small>
        </label>
        <label className="check"><input type="checkbox" checked={s.on} onChange={(e) => setS({ ...s, on: e.target.checked })} />{t("subscribersAdmin.acceptEmailSubscriptions")}{!ready && t("subscribersAdmin.ifYouTurnThis")}</label>
        <label className="field"><span>{t("subscribersAdmin.addressForTheTest")}</span><input type="email" value={testTo} placeholder="you@example.com" onChange={(e) => setTestTo(e.target.value.trim())} /></label>
        <div className="btn-row">
          <button type="button" className="btn solid" disabled={!!busy} onClick={() => call({ on: s.on, from: s.from }, () => (s.on ? t("subscribersAdmin.savedTheEmailSubscribe") : t("adsAdmin.saved")))}>{busy === "save" ? t("common.saving") : t("common.save")}</button>
          <button type="button" className="btn" disabled={!!busy || !status.verified} onClick={() => call({ action: "test", to: testTo }, (j) => t("subscribersAdmin.sentATestEmail", { to: j.to }))}>{busy === "test" ? t("subscribersAdmin.sending") : t("subscribersAdmin.sendTestEmail")}</button>
        </div>
        {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      </section>
    </div>
  );
}
