"use client";

import { useState, type ReactNode } from "react";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

type P = "google" | "kakao" | "naver";
type St = Record<P, { on: boolean; source: "env" | "admin" | null; clientId: string; at?: string }>;


/** 복사 단추가 붙은 값 */
function Copy({ v }: { v: string }) {
  const t = useT("admin");
  const [ok, setOk] = useState(false);
  return (
    <span className="lk-copy">
      <code>{v}</code>
      <button type="button" className="btn quiet" onClick={() => navigator.clipboard?.writeText(v).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}>{ok ? t("mailSetup.copied") : t("domainAdmin.copy")}</button>
    </span>
  );
}

/* 관리 > 로그인: 수단마다 ① 지금 상태 ② 차근차근 안내(접어 둠) ③ 키 넣기 ④ 시험 방법 */
export function LoginKeysAdmin({ init, site, callbacks }: { init: St; site: { name: string; url: string; privacy: string }; callbacks: Record<P, string> }) {
  const tt = useT("admin");
  const t = tt;
  const [st, setSt] = useState(init);
  const host = new URL(site.url).hostname;
  const guides: Record<P, { time: string; steps: ReactNode[]; idLabel: string; secretLabel: string; idPh: string }> = {
    google: {
      time: t("loginKeysAdmin.about15Minutes"),
      idLabel: t("loginKeysAdmin.clientId"), secretLabel: t("loginKeysAdmin.clientSecret"), idPh: "123456789-abc….apps.googleusercontent.com",
      steps: [
        <>{rich(t("loginKeysAdmin.onAComputerOpen"), { a: <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer">{t("loginKeysAdmin.googleCloudConsole")}</a>, b: <b>{t("loginKeysAdmin.youDontNeedTo")}</b> })}</>,
        <>{rich(t("loginKeysAdmin.clickTheProjectPicker"), { b: <b>{t("loginKeysAdmin.newProject")}</b>, b2: <b>{site.name}</b>, b3: <b>{t("aiPanel.create")}</b> })}</>,
        <>{rich(t("loginKeysAdmin.goToTheLeft"), { b: <b>{t("loginKeysAdmin.apisServices")}</b>, b2: <b>{t("loginKeysAdmin.oauthConsentScreen")}</b>, b3: <b>{t("loginKeysAdmin.getStarted")}</b> })}<ul>
            <li>{rich(tt("loginKeysAdmin.appNameShownTo"), { b: <b>{site.name}</b> })}</li>
            <li>{tt("loginKeysAdmin.userSupportEmailYour")}</li>
            <li>{tt("loginKeysAdmin.audience2")} <b>{tt("loginKeysAdmin.external")}</b></li>
            <li>{tt("loginKeysAdmin.contactInformationYourEmail")} <b>{tt("aiPanel.create")}</b></li>
          </ul>
        </>,
        <>{rich(t("loginKeysAdmin.clickOnTheLeft"), { b: <b>{t("loginKeysAdmin.clients")}</b>, b2: <b>{t("loginKeysAdmin.createClient")}</b> })}<ul>
            <li>{tt("loginKeysAdmin.applicationType")} <b>{tt("loginKeysAdmin.webApplication")}</b></li>
            <li>{tt("loginKeysAdmin.nameAnythingEG")}</li>
            <li><b>{tt("loginKeysAdmin.authorizedRedirectUris")}</b> {tt("loginKeysAdmin.addUriPasteThe")}<br /><Copy v={callbacks.google} /></li>
            <li>{tt("loginKeysAdmin.leaveAuthorizedJavascriptOrigins")} <b>{tt("aiPanel.create")}</b></li>
          </ul>
        </>,
        <>{rich(t("loginKeysAdmin.pasteTheAndShown"), { b: <b>{t("loginKeysAdmin.clientId")}</b>, b2: <b>{t("loginKeysAdmin.clientSecret")}</b> })}</>,
        <>{rich(t("loginKeysAdmin.finallyClickOnThe"), { b: <b>{t("loginKeysAdmin.audience")}</b>, b2: <b>{t("loginKeysAdmin.publishApp")}</b>, b3: <b>{t("aiManage.confirm")}</b>, b4: <b>{t("loginKeysAdmin.withoutThisOnlyPeople")}</b> })}</>,
        <>{t("loginKeysAdmin.weRecommendNotUploading")}</>,
      ],
    },
    kakao: {
      time: t("loginKeysAdmin.about15Minutes"),
      idLabel: t("loginKeysAdmin.restApiKey"), secretLabel: t("loginKeysAdmin.clientSecretCode"), idPh: t("loginKeysAdmin.n32LettersAndDigits"),
      steps: [
        <><a href="https://developers.kakao.com/" target="_blank" rel="noopener noreferrer">{t("loginKeysAdmin.kakaoDevelopers")}</a>{t("loginKeysAdmin.logInWithYour")}</>,
        <>{rich(t("loginKeysAdmin.atTheTopUse"), { b: <b>{t("loginKeysAdmin.myApplication")}</b>, b2: <b>{t("loginKeysAdmin.addAnApplication")}</b>, b3: <b>{site.name}</b> })}</>,
        <>{rich(t("loginKeysAdmin.openTheAppYou"), { b: <b>{t("loginKeysAdmin.platform")}</b>, b2: <b>{t("loginKeysAdmin.registerWebPlatformWeb")}</b> })}<br /><Copy v={site.url} /></>,
        <><b>{t("loginKeysAdmin.kakaoLogin")}</b>{t("loginKeysAdmin.underProductSettingsIn")}
          <ul>
            <li>{t("loginKeysAdmin.activation")} <b>ON</b></li>
            <li><b>{t("loginKeysAdmin.turnOpenidConnectOn")}</b> {t("loginKeysAdmin.requiredLoginFailsWithout")}</li>
            <li><b>{t("loginKeysAdmin.registerRedirectUri")}</b> {t("loginKeysAdmin.enterTheAddressBelow")}<br /><Copy v={callbacks.kakao} /></li>
          </ul>
        </>,
        <>{rich(t("loginKeysAdmin.underTheSameKakao"), { b: <b>{t("loginKeysAdmin.security")}</b>, b2: <b>{t("loginKeysAdmin.generateCode")}</b>, b3: <b>{t("loginKeysAdmin.enabled")}</b> })}</>,
        <>{t("loginKeysAdmin.youDontNeedTo2")}</>,
        <><b>{tt("loginKeysAdmin.appKeys")}</b>{rich(t("loginKeysAdmin.enterTheUnderApp"), { b: <b>{t("loginKeysAdmin.restApiKey")}</b>, b2: <b>{t("loginKeysAdmin.clientSecretCode")}</b> })}</>,
        <>{t("loginKeysAdmin.kakaoMayChangeMenu")}</>,
      ],
    },
    naver: {
      time: t("loginKeysAdmin.n10MinutesReviewTakes"),
      idLabel: "Client ID", secretLabel: "Client Secret", idPh: t("loginKeysAdmin.theClientIdFrom"),
      steps: [
        <><a href="https://developers.naver.com/apps/" target="_blank" rel="noopener noreferrer">{t("loginKeysAdmin.naverDevelopers")}</a>{t("loginKeysAdmin.logInWithYour2")} <b>Application</b> → <b>{t("loginKeysAdmin.registerApplication")}</b>.</>,
        <>{rich(t("loginKeysAdmin.applicationNameApiNo"), { b: <b>{site.name}</b>, b2: <b>{t("loginKeysAdmin.naverLogin")}</b> })}</>,
        <>{rich(t("loginKeysAdmin.loginOpenApiService"), { b: <b>{t("loginKeysAdmin.pcWeb")}</b> })}<ul>
            <li>{tt("loginKeysAdmin.serviceUrl")} <Copy v={site.url} /></li>
            <li>{tt("loginKeysAdmin.naverLoginCallbackUrl")} <Copy v={callbacks.naver} /></li>
          </ul>
          → <b>{tt("loginKeysAdmin.register")}</b>
        </>,
        <>{rich(t("loginKeysAdmin.enterTheAndShown"), { b: <b>Client ID</b>, b2: <b>Client Secret</b> })}</>,
        <>{rich(t("loginKeysAdmin.atFirstItsIn"), { b: <b>{t("loginKeysAdmin.memberManagement")}</b>, b2: <b>{t("loginKeysAdmin.reviewRequest")}</b>, copy: <Copy v={site.privacy} /> })}</>,
      ],
    },
  };
  return (
    <div className="lk">
      {(["google", "kakao", "naver"] as P[]).map((p) => <Card key={p} p={p} st={st[p]} g={guides[p]} host={host} onSaved={setSt} />)}
      <section className="admin-box">
        <h2>{t("loginKeysAdmin.testThatItWorks")}</h2>
        <ol className="lk-steps">
          <li>{rich(t("loginKeysAdmin.openAInYour"), { b: <b>{t("loginKeysAdmin.privateIncognitoWindow")}</b> })}</li>
          <li>{rich(t("loginKeysAdmin.inThePrivateWindow"), { copy: <Copy v={`${site.url}/login`} /> })}</li>
          <li>{t("loginKeysAdmin.ifTheNicknameScreen")}</li>
          <li><b>{t("loginKeysAdmin.ifYouChangeThe")}</b> {t("loginKeysAdmin.youllNeedToUpdate")}</li>
        </ol>
      </section>
    </div>
  );
}

function Card({ p, st, g, host, onSaved }: { p: P; st: St[P]; g: { time: string; steps: ReactNode[]; idLabel: string; secretLabel: string; idPh: string }; host: string; onSaved: (s: St) => void }) {
  const tt = useT("admin");
  const t = tt;
  const tp = useT("public");
  const [id, setId] = useState(st.clientId);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null);
  const send = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/login-keys", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: p, ...body }) });
    const j = await r.json().catch(() => ({ error: t("common.badResponse") }));
    setBusy(false);
    if (!r.ok) { setMsg({ t: j.error ?? t("common.saveFail"), err: true }); return; }
    onSaved(j); setSecret(""); setMsg({ t: ok });
  };
  return (
    <section className="admin-box lk-card">
      <h2>{t("loginKeysAdmin.login", { v: tp(`provider.${p}`) })}<span className={`state${st.on ? "" : " off"}`}>{st.on ? tt("loginKeysAdmin.on") : tt("loginKeysAdmin.off")}</span></h2>
      {st.source === "env" ? (
        <p className="hint">{t("loginKeysAdmin.itsTurnedOnBy")}</p>
      ) : (
        <>
          <details className="lk-guide" open={!st.on}>
            <summary>{st.on ? t("loginKeysAdmin.seeTheSetupSteps") : t("loginKeysAdmin.howToCreateA", { v: tp(`provider.${p}`) })} <small className="hint">({g.time})</small></summary>
            <ol className="lk-steps">{g.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          </details>
          <div className="form-row">
            <label className="field"><span>{g.idLabel}</span><input type="text" autoComplete="off" spellCheck={false} placeholder={g.idPh} value={id} onChange={(e) => setId(e.target.value.trim())} /></label>
            <label className="field"><span>{g.secretLabel}</span><input type="password" autoComplete="new-password" spellCheck={false} placeholder={st.on ? t("loginKeysAdmin.enterOnlyToChange") : t("loginKeysAdmin.paste")} value={secret} onChange={(e) => setSecret(e.target.value.trim())} /></label>
          </div>
          <p className="hint">{t("loginKeysAdmin.secretsAreStoredEncrypted")} <b>{host}</b></p>
          <div className="btn-row">
            <button type="button" className="btn solid" disabled={busy || !id || (!st.on && !secret)} onClick={() => send({ clientId: id, secret }, t("loginKeysAdmin.turnedOnLoginTry", { v: tp(`provider.${p}`) }))}>{st.on ? t("common.save") : t("loginKeysAdmin.saveAndTurnOn")}</button>
            {st.on && <button type="button" className="btn quiet danger-text" disabled={busy} onClick={() => { if (confirm(t("loginKeysAdmin.turnOffLoginMembers", { v: tp(`provider.${p}`) }))) void send({ remove: true }, t("loginKeysAdmin.turnedOffLogin", { v: tp(`provider.${p}`) })); }}>{t("loginKeysAdmin.turnOff")}</button>}
          </div>
          {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.t}</p>}
        </>
      )}
    </section>
  );
}
