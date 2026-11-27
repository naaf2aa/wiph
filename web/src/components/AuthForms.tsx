"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

async function post(url: string, body: unknown): Promise<{ ok?: boolean; error?: string; [k: string]: unknown }> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요. 잠시 뒤 다시 시도해 주세요." }));
}

const NICK_RE = /^[가-힣a-zA-Z0-9_]+$/;
function nickHint(v: string) {
  if (!v) return "2~12자, 한글·영문·숫자·밑줄(_)";
  if (v.length < 2 || v.length > 12) return "2~12자로 정해 주세요.";
  if (!NICK_RE.test(v)) return "한글, 영문, 숫자, 밑줄(_)만 쓸 수 있어요.";
  return "";
}

/** 가입 마무리: 닉네임 정하기 */
export function NickForm({ next }: { next: string }) {
  const router = useRouter();
  const [nick, setNick] = useState("");
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const hint = nickHint(nick);
  const ok = nick && !hint && agree && !busy;
  return (
    <form className="form-grid" noValidate onSubmit={async (e) => {
      e.preventDefault(); if (!ok) return;
      setBusy(true); setErr("");
      const r = await post("/api/me/nickname", { nick, agree, next });
      setBusy(false);
      if (r.error) setErr(r.error); else router.push(String(r.next));
    }}>
      <label className="field"><span>닉네임</span>
        <input type="text" id="wcNick" maxLength={12} autoComplete="off" placeholder="예: 납땜하는곰" value={nick} onChange={(e) => { setNick(e.target.value.trim()); setErr(""); }} aria-describedby="wcMsg" autoFocus />
        <small id="wcMsg" className={err || (nick && hint) ? "err" : "hint"}>{err || hint || "제출하면 이미 쓰는 닉네임인지 확인해요."}</small>
      </label>
      <div className="nick-preview" aria-hidden="true"><div className="c-av">{nick ? nick[0] : "?"}</div><div><b>{nick || "닉네임"}</b> <span className="grade">새내기</span><p>댓글에는 이렇게 보여요.</p></div></div>
      <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />이용 규칙과 <Link href="/privacy">개인정보처리방침</Link>에 동의해요 (필수)</label>
      <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn solid" disabled={!ok}>{busy ? "확인하는 중…" : "가입 마치기"}</button></div>
    </form>
  );
}

/** OTP 설정: 6자리 확인 → 복구 코드 보여 주기 */
export function OtpSetupForm({ next }: { next: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  if (codes) {
    return (
      <section className="recovery" aria-labelledby="recH">
        <h2 id="recH">복구 코드</h2>
        <p className="lead">휴대폰을 잃어버렸을 때 6자리 숫자 대신 쓰는 코드예요. 한 코드는 한 번만 쓸 수 있어요. 지금만 보여 주니 안전한 곳에 저장해 두세요.</p>
        <div className="codes num">{codes.map((c) => <span key={c}>{c}</span>)}</div>
        <div className="btn-row"><button type="button" className="btn quiet" onClick={() => navigator.clipboard?.writeText(codes.join("\n")).then(() => setErr("복구 코드를 복사했어요."), () => setErr("복사하지 못했어요. 코드를 직접 적어 두세요."))}>코드 복사</button></div>
        {err && <span className="hint" role="status">{err}</span>}
        <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />복구 코드를 안전한 곳에 저장했어요</label>
        <div className="actions" style={{ justifyContent: "flex-start" }}><button type="button" className="btn solid" disabled={!saved} onClick={() => { router.push(next); router.refresh(); }}>설정 마치기</button></div>
      </section>
    );
  }
  return (
    <form className="otp-form" noValidate onSubmit={async (e) => {
      e.preventDefault();
      if (!/^\d{6}$/.test(code)) { setErr("앱에 뜬 6자리 숫자를 넣어 주세요."); return; }
      setBusy(true); setErr("");
      const r = await post("/api/otp/enable", { code });
      setBusy(false);
      if (r.error) setErr(r.error); else setCodes(r.codes as string[]);
    }}>
      <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" aria-label="6자리 인증 숫자" aria-describedby="otpErr" value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setErr(""); }} />
      <button type="submit" className="btn solid" disabled={busy}>{busy ? "확인 중…" : "확인"}</button>
      <span className="err" id="otpErr" role="alert">{err}</span>
    </form>
  );
}

/** 로그인 2단계 */
export function OtpVerifyForm({ next }: { next: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [rec, setRec] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (value: string) => {
    setBusy(true); setErr("");
    const r = await post("/api/otp/verify", { code: value, next });
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    router.push(r.usedRecovery ? "/me?recovery=1" : String(r.next)); router.refresh();
  };
  return (
    <>
      {!rec ? (
        <form className="otp-form" noValidate onSubmit={(e) => { e.preventDefault(); if (/^\d{6}$/.test(code)) submit(code); else setErr("6자리 숫자를 넣어 주세요."); }}>
          <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" aria-label="6자리 인증 숫자" aria-describedby="ovErr" value={code} autoFocus onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setErr(""); }} />
          <button type="submit" className="btn solid" disabled={busy}>{busy ? "확인 중…" : "로그인"}</button>
        </form>
      ) : (
        <form className="otp-form" noValidate onSubmit={(e) => { e.preventDefault(); submit(code); }}>
          <input type="text" maxLength={9} placeholder="ABCD-EFGH" aria-label="복구 코드" autoComplete="off" value={code} autoFocus onChange={(e) => { setCode(e.target.value.toUpperCase()); setErr(""); }} />
          <button type="submit" className="btn" disabled={busy}>복구 코드로 로그인</button>
        </form>
      )}
      <span className="err" id="ovErr" role="alert">{err}</span>
      <button type="button" className="linkish" onClick={() => { setRec(!rec); setCode(""); setErr(""); }}>{rec ? "인증 앱 숫자로 로그인할게요" : "휴대폰이 없어요. 복구 코드로 로그인할게요"}</button>
    </>
  );
}

export function LogoutButton() {
  const router = useRouter();
  return <button type="button" className="btn quiet" onClick={async () => { await post("/api/auth/logout", {}); router.push("/"); router.refresh(); }}>로그아웃</button>;
}

export function RenameForm({ current, disabledReason }: { current: string; disabledReason?: string }) {
  const router = useRouter();
  const [nick, setNick] = useState(current);
  const [msg, setMsg] = useState(disabledReason ?? "30일에 한 번 바꿀 수 있어요. 지난 글의 이름도 같이 바뀌어요.");
  const [isErr, setIsErr] = useState(false);
  return (
    <form className="form-grid" noValidate style={{ maxWidth: 420 }} onSubmit={async (e) => {
      e.preventDefault();
      if (nick === current) { setMsg("지금 닉네임과 같아요."); setIsErr(true); return; }
      const h = nickHint(nick); if (h) { setMsg(h); setIsErr(true); return; }
      const r = await post("/api/me/nickname", { nick });
      if (r.error) { setMsg(r.error); setIsErr(true); } else { setMsg(`닉네임을 ${nick}(으)로 바꿨어요.`); setIsErr(false); router.refresh(); }
    }}>
      <label className="field"><span>새 닉네임</span>
        <input type="text" maxLength={12} value={nick} disabled={!!disabledReason} onChange={(e) => setNick(e.target.value.trim())} aria-describedby="rnMsg" />
        <small id="rnMsg" className={isErr ? "err" : "hint"}>{msg}</small>
      </label>
      <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn" disabled={!!disabledReason}>바꾸기</button></div>
    </form>
  );
}

export function WithdrawForm({ nick }: { nick: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  if (!open) return <button type="button" className="btn danger" onClick={() => setOpen(true)}>탈퇴하기</button>;
  return (
    <form className="withdraw" noValidate onSubmit={async (e) => {
      e.preventDefault(); if (v !== nick) return;
      const r = await post("/api/me/withdraw", { nick: v });
      if (r.error) setErr(r.error); else { router.push("/"); router.refresh(); }
    }}>
      <label className="field"><span>확인을 위해 닉네임 <b>{nick}</b>을(를) 그대로 써 주세요</span><input type="text" autoComplete="off" value={v} autoFocus onChange={(e) => setV(e.target.value)} /></label>
      {err && <span className="err" role="alert">{err}</span>}
      <div className="btn-row"><button type="button" className="btn quiet" onClick={() => { setOpen(false); setV(""); }}>취소</button><button type="submit" className="btn danger" disabled={v !== nick}>탈퇴할게요</button></div>
    </form>
  );
}
