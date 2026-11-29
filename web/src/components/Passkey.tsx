"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { Icon } from "./Icon";
import { useT, useZone } from "@/i18n/client";
import { rich } from "@/i18n/rich";
import { fmtYmd } from "@/lib/zone";

/* 패스키 화면 조각: 로그인 단추, 가입 폼, 내 정보의 패스키 목록, 복구 코드 보여 주기 */
type T = ReturnType<typeof useT<"public">>;
async function post(t: T, body: Record<string, unknown>): Promise<{ ok?: boolean; error?: string; [k: string]: unknown }> {
  const r = await fetch("/api/auth/passkey", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: t("auth.badResponse") }));
  return r.ok ? j : { error: j.error ?? t("passkey.failed") };
}
const cancelled = (e: unknown) => (e as Error)?.name === "NotAllowedError" || (e as Error)?.name === "AbortError";
const deviceName = (t: T) => {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  return /iPhone|iPad/.test(ua) ? "iPhone·iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : t("passkey.thisDevice");
};

/** 복구 코드: 지금만 보여 주고, 저장했다고 확인하면 다음으로 */
export function RecoveryCodes({ codes, onDone, label }: { codes: string[]; onDone: () => void; label?: string }) {
  const t = useT("public");
  const [saved, setSaved] = useState(false);
  const [msg, setMsg] = useState("");
  return (
    <section className="recovery" aria-labelledby="pkRecH">
      <h2 id="pkRecH">{t("auth.recovery.title")}</h2>
      <p className="lead">{t("passkey.recoveryLead")}</p>
      <div className="codes num">{codes.map((c) => <span key={c}>{c}</span>)}</div>
      <div className="btn-row"><button type="button" className="btn quiet" onClick={() => navigator.clipboard?.writeText(codes.join("\n")).then(() => setMsg(t("auth.recovery.copied")), () => setMsg(t("auth.recovery.copyFail")))}>{t("auth.recovery.copy")}</button></div>
      {msg && <span className="hint" role="status">{msg}</span>}
      <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />{t("auth.recovery.saved")}</label>
      <div className="actions" style={{ justifyContent: "flex-start" }}><button type="button" className="btn solid" disabled={!saved} onClick={onDone}>{label ?? t("passkey.continue")}</button></div>
    </section>
  );
}

/** 로그인 화면: 패스키로 로그인 + 복구 코드로 들어오기 */
export function PasskeyLogin({ next, primary }: { next: string; primary: boolean }) {
  const t = useT("public");
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState(false);
  const [nick, setNick] = useState("");
  const [code, setCode] = useState("");
  async function login() {
    setErr(""); setBusy(true);
    try {
      const opts = await post(t, { action: "login-options" });
      if (opts.error) throw new Error(opts.error);
      const response = await startAuthentication({ optionsJSON: opts as never });
      const r = await post(t, { action: "login", response, next });
      if (r.error) throw new Error(r.error);
      router.push(String(r.next)); router.refresh();
    } catch (e) { if (!cancelled(e)) setErr((e as Error).message || t("passkey.loginFail")); }
    setBusy(false);
  }
  async function recover(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    const r = await post(t, { action: "recover", nick, code });
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    router.push(String(r.next)); router.refresh();
  }
  return (
    <div className="pk-login">
      <button type="button" className={`gbtn gbtn-passkey${primary ? " solid" : ""}`} disabled={busy} onClick={login}><span className="gmark" aria-hidden="true"><Icon name="lock" /></span>{busy ? t("auth.checking") : t("passkey.login")}</button>
      {err && <p className="err" role="alert">{err}</p>}
      <p className="hint pk-links"><Link href={`/join${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}>{t("passkey.join")}</Link><span aria-hidden="true"> · </span><button type="button" className="linkish" onClick={() => setRec(!rec)} aria-expanded={rec}>{t("passkey.recover")}</button></p>
      {rec && (
        <form className="pk-rec form-grid" onSubmit={recover} noValidate>
          <label className="field"><span>{t("auth.nick.label")}</span><input type="text" maxLength={12} autoComplete="username" value={nick} onChange={(e) => setNick(e.target.value.trim())} /></label>
          <label className="field"><span>{t("auth.recovery.title")}</span><input type="text" maxLength={12} autoComplete="off" placeholder="ABCD-EFGH" className="num" value={code} onChange={(e) => setCode(e.target.value)} /></label>
          <div className="btn-row"><button type="submit" className="btn" disabled={busy || !nick || code.length < 8}>{t("passkey.enter")}</button></div>
        </form>
      )}
    </div>
  );
}

/** 가입: 닉네임 + 동의 (+ 설치 코드) → 패스키 만들기 → 복구 코드 */
export function JoinForm({ next, setup, docker = false }: { next: string; setup: boolean; docker?: boolean }) {
  const t = useT("public");
  const router = useRouter();
  const [nick, setNick] = useState("");
  const [agree, setAgree] = useState(false);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ codes: string[]; next: string } | null>(null);
  const supported = typeof window === "undefined" || browserSupportsWebAuthn();
  if (done) return <RecoveryCodes codes={done.codes} label={setup ? t("passkey.startSetup") : t("auth.nick.finish")} onDone={() => { router.push(done.next); router.refresh(); }} />;
  return (
    <form className="form-grid" noValidate onSubmit={async (e) => {
      e.preventDefault(); setErr(""); setBusy(true);
      try {
        const opts = await post(t, { action: "join-options", nick, agree, setupCode: setup ? code : undefined });
        if (opts.error) throw new Error(opts.error);
        const response = await startRegistration({ optionsJSON: opts as never });
        const r = await post(t, { action: "register", response, name: deviceName(t), next });
        if (r.error) throw new Error(r.error);
        setDone({ codes: (r.recovery as string[]) ?? [], next: String(r.next ?? next) });
      } catch (e) { if (!cancelled(e)) setErr((e as Error).message || t("passkey.joinFail")); }
      setBusy(false);
    }}>
      {setup && (
        <label className="field"><span>{t("passkey.setupCode")}</span>
          <input type="text" maxLength={20} autoComplete="off" className="num" placeholder={t(docker ? "passkey.setupCodeWhereDocker" : "passkey.setupCodeWhere")} value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
          <small className="hint">{t("passkey.setupCodeHint")}</small>
        </label>
      )}
      <label className="field"><span>{t("auth.nick.label")}</span>
        <input type="text" maxLength={12} autoComplete="username webauthn" placeholder={t("auth.nick.example")} value={nick} onChange={(e) => { setNick(e.target.value.trim()); setErr(""); }} autoFocus={!setup} />
        <small className="hint">{t("passkey.nickOnly")}</small>
      </label>
      <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />{rich(t("auth.nick.agree"), { privacy: <Link href="/privacy">{t("shell.privacy")}</Link> })}</label>
      {!supported && <p className="err">{t("passkey.unsupported")}</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn solid" disabled={busy || !supported || !nick || !agree || (setup && code.length < 8)}>{busy ? t("passkey.creating") : t("passkey.createJoin")}</button></div>
      <p className="hint">{t("passkey.about")}</p>
    </form>
  );
}

/** 내 정보: 패스키 목록, 이 기기에 더하기, 지우기 */
export function PasskeyManager({ keys, prompt }: { keys: { id: string; name: string; createdAt: string; usedAt?: string; here: boolean }[]; prompt: boolean }) {
  const t = useT("public");
  const z = useZone();
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const d = (iso?: string) => (iso ? fmtYmd(iso, z) : "");
  async function add() {
    setErr(""); setBusy(true);
    try {
      const opts = await post(t, { action: "add-options" });
      if (opts.error) throw new Error(opts.error);
      const response = await startRegistration({ optionsJSON: opts as never });
      const r = await post(t, { action: "register", response, name: deviceName(t) });
      if (r.error) throw new Error(r.error);
      if (Array.isArray(r.recovery)) setCodes(r.recovery as string[]); else router.refresh();
    } catch (e) { if (!cancelled(e)) setErr((e as Error).message || t("passkey.addFail")); }
    setBusy(false);
  }
  async function remove(id: string) {
    if (!confirm(t("passkey.removeConfirm"))) return;
    const r = await post(t, { action: "remove", id });
    if (r.error) setErr(r.error); else router.refresh();
  }
  if (codes) return <RecoveryCodes codes={codes} label={t("auth.otp.confirm")} onDone={() => { setCodes(null); router.refresh(); }} />;
  return (
    <div className="pk-manage">
      {prompt && <div className="banner warn"><span>{t("passkey.recoveredPrompt")}</span></div>}
      {keys.length ? (
        <ul className="pk-list">
          {keys.map((k) => (
            <li key={k.id}>
              <b>{k.name}</b>{!k.here && <span className="hint"> {t("passkey.otherHost")}</span>}
              <span className="hint">{t("passkey.created", { date: d(k.createdAt) })}{k.usedAt ? ` · ${t("passkey.lastUsed", { date: d(k.usedAt) })}` : ""}</span>
              <button type="button" className="btn quiet danger-text" onClick={() => remove(k.id)}>{t("passkey.remove")}</button>
            </li>
          ))}
        </ul>
      ) : <p className="hint">{t("passkey.none")}</p>}
      <div className="btn-row"><button type="button" className={`btn${prompt || !keys.length ? " solid" : ""}`} disabled={busy} onClick={add}>{busy ? t("passkey.creatingShort") : t("passkey.createHere")}</button></div>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
