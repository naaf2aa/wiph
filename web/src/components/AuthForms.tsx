"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLang, useT } from "@/i18n/client";
import type { Lang } from "@/i18n/core";
import { nickCharsOk } from "@/lib/nick";
import { rich } from "@/i18n/rich";

async function post(url: string, body: unknown, badResponse: string): Promise<{ ok?: boolean; error?: string; [k: string]: unknown }> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: badResponse }));
}

type T = ReturnType<typeof useT<"public">>;
function nickHint(v: string, t: T, lang: Lang) {
  if (!v) return t("auth.nick.rule");
  if (v.length < 2 || v.length > 12) return t("auth.nick.length");
  if (!nickCharsOk(v, lang)) return t("auth.nick.chars");
  return "";
}

/** 가입 마무리: 닉네임 정하기 */
export function NickForm({ next }: { next: string }) {
  const t = useT("public");
  const lang = useLang();
  const router = useRouter();
  const [nick, setNick] = useState("");
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const hint = nickHint(nick, t, lang);
  const ok = nick && !hint && agree && !busy;
  return (
    <form className="form-grid" noValidate onSubmit={async (e) => {
      e.preventDefault(); if (!ok) return;
      setBusy(true); setErr("");
      const r = await post("/api/me/nickname", { nick, agree, next }, t("auth.badResponse"));
      setBusy(false);
      if (r.error) setErr(r.error); else router.push(String(r.next));
    }}>
      <label className="field"><span>{t("auth.nick.label")}</span>
        <input type="text" id="wcNick" maxLength={12} autoComplete="off" placeholder={t("auth.nick.example")} value={nick} onChange={(e) => { setNick(e.target.value.trim()); setErr(""); }} aria-describedby="wcMsg" autoFocus />
        <small id="wcMsg" className={err || (nick && hint) ? "err" : "hint"}>{err || hint || t("auth.nick.checkOnSubmit")}</small>
      </label>
      <div className="nick-preview" aria-hidden="true"><div className="c-av">{nick ? nick[0] : "?"}</div><div><b>{nick || t("auth.nick.label")}</b> <span className="grade">{t("grade.new")}</span><p>{t("auth.nick.preview")}</p></div></div>
      <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />{rich(t("auth.nick.agree"), { privacy: <Link href="/privacy">{t("shell.privacy")}</Link> })}</label>
      <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn solid" disabled={!ok}>{busy ? t("auth.checking") : t("auth.nick.finish")}</button></div>
    </form>
  );
}

/** OTP 설정: 6자리 확인 → 복구 코드 보여 주기 */
export function OtpSetupForm({ next }: { next: string }) {
  const t = useT("public");
  const router = useRouter();
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  if (codes) {
    return (
      <section className="recovery" aria-labelledby="recH">
        <h2 id="recH">{t("auth.recovery.title")}</h2>
        <p className="lead">{t("auth.recovery.lead")}</p>
        <div className="codes num">{codes.map((c) => <span key={c}>{c}</span>)}</div>
        <div className="btn-row"><button type="button" className="btn quiet" onClick={() => navigator.clipboard?.writeText(codes.join("\n")).then(() => setErr(t("auth.recovery.copied")), () => setErr(t("auth.recovery.copyFail")))}>{t("auth.recovery.copy")}</button></div>
        {err && <span className="hint" role="status">{err}</span>}
        <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />{t("auth.recovery.saved")}</label>
        <div className="actions" style={{ justifyContent: "flex-start" }}><button type="button" className="btn solid" disabled={!saved} onClick={() => { router.push(next); router.refresh(); }}>{t("auth.otp.finish")}</button></div>
      </section>
    );
  }
  return (
    <form className="otp-form" noValidate onSubmit={async (e) => {
      e.preventDefault();
      if (!/^\d{6}$/.test(code)) { setErr(t("auth.otp.needAppCode")); return; }
      setBusy(true); setErr("");
      const r = await post("/api/otp/enable", { code }, t("auth.badResponse"));
      setBusy(false);
      if (r.error) setErr(r.error); else setCodes(r.codes as string[]);
    }}>
      <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" aria-label={t("auth.otp.codeLabel")} aria-describedby="otpErr" value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setErr(""); }} />
      <button type="submit" className="btn solid" disabled={busy}>{busy ? t("auth.checking") : t("auth.otp.confirm")}</button>
      <span className="err" id="otpErr" role="alert">{err}</span>
    </form>
  );
}

/** 로그인 2단계 */
export function OtpVerifyForm({ next }: { next: string }) {
  const t = useT("public");
  const router = useRouter();
  const [code, setCode] = useState("");
  const [rec, setRec] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (value: string) => {
    setBusy(true); setErr("");
    const r = await post("/api/otp/verify", { code: value, next }, t("auth.badResponse"));
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    router.push(r.usedRecovery ? "/me?recovery=1" : String(r.next)); router.refresh();
  };
  return (
    <>
      {!rec ? (
        <form className="otp-form" noValidate onSubmit={(e) => { e.preventDefault(); if (/^\d{6}$/.test(code)) submit(code); else setErr(t("auth.otp.needCode")); }}>
          <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" aria-label={t("auth.otp.codeLabel")} aria-describedby="ovErr" value={code} autoFocus onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setErr(""); }} />
          <button type="submit" className="btn solid" disabled={busy}>{busy ? t("auth.checking") : t("shell.login")}</button>
        </form>
      ) : (
        <form className="otp-form" noValidate onSubmit={(e) => { e.preventDefault(); submit(code); }}>
          <input type="text" maxLength={9} placeholder="ABCD-EFGH" aria-label={t("auth.recovery.title")} autoComplete="off" value={code} autoFocus onChange={(e) => { setCode(e.target.value.toUpperCase()); setErr(""); }} />
          <button type="submit" className="btn" disabled={busy}>{t("auth.otp.withRecovery")}</button>
        </form>
      )}
      <span className="err" id="ovErr" role="alert">{err}</span>
      <button type="button" className="linkish" onClick={() => { setRec(!rec); setCode(""); setErr(""); }}>{rec ? t("auth.otp.useApp") : t("auth.otp.noPhone")}</button>
    </>
  );
}

export function LogoutButton() {
  const t = useT("public");
  const router = useRouter();
  return <button type="button" className="btn quiet" onClick={async () => { await post("/api/auth/logout", {}, t("auth.badResponse")); router.push("/"); router.refresh(); }}>{t("auth.logout")}</button>;
}

export function RenameForm({ current, disabledReason }: { current: string; disabledReason?: string }) {
  const t = useT("public");
  const lang = useLang();
  const router = useRouter();
  const [nick, setNick] = useState(current);
  const [msg, setMsg] = useState(disabledReason ?? t("auth.rename.hint"));
  const [isErr, setIsErr] = useState(false);
  return (
    <form className="form-grid" noValidate style={{ maxWidth: 420 }} onSubmit={async (e) => {
      e.preventDefault();
      if (nick === current) { setMsg(t("auth.rename.same")); setIsErr(true); return; }
      const h = nickHint(nick, t, lang); if (h) { setMsg(h); setIsErr(true); return; }
      const r = await post("/api/me/nickname", { nick }, t("auth.badResponse"));
      if (r.error) { setMsg(r.error); setIsErr(true); } else { setMsg(t("auth.rename.done", { nick })); setIsErr(false); router.refresh(); }
    }}>
      <label className="field"><span>{t("auth.rename.label")}</span>
        <input type="text" maxLength={12} value={nick} disabled={!!disabledReason} onChange={(e) => setNick(e.target.value.trim())} aria-describedby="rnMsg" />
        <small id="rnMsg" className={isErr ? "err" : "hint"}>{msg}</small>
      </label>
      <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn" disabled={!!disabledReason}>{t("auth.rename.submit")}</button></div>
    </form>
  );
}

export function WithdrawForm({ nick }: { nick: string }) {
  const t = useT("public");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  if (!open) return <button type="button" className="btn danger" onClick={() => setOpen(true)}>{t("auth.withdraw.open")}</button>;
  return (
    <form className="withdraw" noValidate onSubmit={async (e) => {
      e.preventDefault(); if (v !== nick) return;
      const r = await post("/api/me/withdraw", { nick: v }, t("auth.badResponse"));
      if (r.error) setErr(r.error); else { router.push("/"); router.refresh(); }
    }}>
      <label className="field"><span>{rich(t("auth.withdraw.confirm"), { nick: <b>{nick}</b> })}</span><input type="text" autoComplete="off" value={v} autoFocus onChange={(e) => setV(e.target.value)} /></label>
      {err && <span className="err" role="alert">{err}</span>}
      <div className="btn-row"><button type="button" className="btn quiet" onClick={() => { setOpen(false); setV(""); }}>{t("common.cancel")}</button><button type="submit" className="btn danger" disabled={v !== nick}>{t("auth.withdraw.submit")}</button></div>
    </form>
  );
}
