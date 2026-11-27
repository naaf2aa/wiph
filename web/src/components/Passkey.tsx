"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { Icon } from "./Icon";

/* 패스키 화면 조각: 로그인 단추, 가입 폼, 내 정보의 패스키 목록, 복구 코드 보여 주기 */
async function post(body: Record<string, unknown>): Promise<{ ok?: boolean; error?: string; [k: string]: unknown }> {
  const r = await fetch("/api/auth/passkey", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
  return r.ok ? j : { error: j.error ?? "요청을 처리하지 못했어요." };
}
const cancelled = (e: unknown) => (e as Error)?.name === "NotAllowedError" || (e as Error)?.name === "AbortError";
const deviceName = () => {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  return /iPhone|iPad/.test(ua) ? "iPhone·iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "이 기기";
};

/** 복구 코드: 지금만 보여 주고, 저장했다고 확인하면 다음으로 */
export function RecoveryCodes({ codes, onDone, label = "계속" }: { codes: string[]; onDone: () => void; label?: string }) {
  const [saved, setSaved] = useState(false);
  const [msg, setMsg] = useState("");
  return (
    <section className="recovery" aria-labelledby="pkRecH">
      <h2 id="pkRecH">복구 코드</h2>
      <p className="lead">패스키가 있는 기기를 잃어버렸거나 사이트 주소가 바뀌었을 때, 닉네임과 이 코드로 들어와 새 패스키를 만들 수 있어요. 한 코드는 한 번만 쓸 수 있어요. 지금만 보여 주니 안전한 곳에 저장해 두세요.</p>
      <div className="codes num">{codes.map((c) => <span key={c}>{c}</span>)}</div>
      <div className="btn-row"><button type="button" className="btn quiet" onClick={() => navigator.clipboard?.writeText(codes.join("\n")).then(() => setMsg("복구 코드를 복사했어요."), () => setMsg("복사하지 못했어요. 코드를 직접 적어 두세요."))}>코드 복사</button></div>
      {msg && <span className="hint" role="status">{msg}</span>}
      <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />복구 코드를 안전한 곳에 저장했어요</label>
      <div className="actions" style={{ justifyContent: "flex-start" }}><button type="button" className="btn solid" disabled={!saved} onClick={onDone}>{label}</button></div>
    </section>
  );
}

/** 로그인 화면: 패스키로 로그인 + 복구 코드로 들어오기 */
export function PasskeyLogin({ next, primary }: { next: string; primary: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState(false);
  const [nick, setNick] = useState("");
  const [code, setCode] = useState("");
  async function login() {
    setErr(""); setBusy(true);
    try {
      const opts = await post({ action: "login-options" });
      if (opts.error) throw new Error(opts.error);
      const response = await startAuthentication({ optionsJSON: opts as never });
      const r = await post({ action: "login", response, next });
      if (r.error) throw new Error(r.error);
      router.push(String(r.next)); router.refresh();
    } catch (e) { if (!cancelled(e)) setErr((e as Error).message || "로그인하지 못했어요."); }
    setBusy(false);
  }
  async function recover(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    const r = await post({ action: "recover", nick, code });
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    router.push(String(r.next)); router.refresh();
  }
  return (
    <div className="pk-login">
      <button type="button" className={`gbtn gbtn-passkey${primary ? " solid" : ""}`} disabled={busy} onClick={login}><span className="gmark" aria-hidden="true"><Icon name="lock" /></span>{busy ? "확인하는 중…" : "패스키로 로그인"}</button>
      {err && <p className="err" role="alert">{err}</p>}
      <p className="hint pk-links"><Link href={`/join${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}>패스키로 가입하기</Link><span aria-hidden="true"> · </span><button type="button" className="linkish" onClick={() => setRec(!rec)} aria-expanded={rec}>복구 코드로 들어가기</button></p>
      {rec && (
        <form className="pk-rec form-grid" onSubmit={recover} noValidate>
          <label className="field"><span>닉네임</span><input type="text" maxLength={12} autoComplete="username" value={nick} onChange={(e) => setNick(e.target.value.trim())} /></label>
          <label className="field"><span>복구 코드</span><input type="text" maxLength={12} autoComplete="off" placeholder="ABCD-EFGH" className="num" value={code} onChange={(e) => setCode(e.target.value)} /></label>
          <div className="btn-row"><button type="submit" className="btn" disabled={busy || !nick || code.length < 8}>들어가기</button></div>
        </form>
      )}
    </div>
  );
}

/** 가입: 닉네임 + 동의 (+ 설치 코드) → 패스키 만들기 → 복구 코드 */
export function JoinForm({ next, setup }: { next: string; setup: boolean }) {
  const router = useRouter();
  const [nick, setNick] = useState("");
  const [agree, setAgree] = useState(false);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ codes: string[]; next: string } | null>(null);
  const supported = typeof window === "undefined" || browserSupportsWebAuthn();
  if (done) return <RecoveryCodes codes={done.codes} label={setup ? "사이트 설정 시작" : "가입 마치기"} onDone={() => { router.push(done.next); router.refresh(); }} />;
  return (
    <form className="form-grid" noValidate onSubmit={async (e) => {
      e.preventDefault(); setErr(""); setBusy(true);
      try {
        const opts = await post({ action: "join-options", nick, agree, setupCode: setup ? code : undefined });
        if (opts.error) throw new Error(opts.error);
        const response = await startRegistration({ optionsJSON: opts as never });
        const r = await post({ action: "register", response, name: deviceName(), next });
        if (r.error) throw new Error(r.error);
        setDone({ codes: (r.recovery as string[]) ?? [], next: String(r.next ?? next) });
      } catch (e) { if (!cancelled(e)) setErr((e as Error).message || "가입하지 못했어요."); }
      setBusy(false);
    }}>
      {setup && (
        <label className="field"><span>설치 코드</span>
          <input type="text" maxLength={20} autoComplete="off" className="num" placeholder="AWS 콘솔의 스택 출력(Outputs)에 있어요" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
          <small className="hint">이 코드로 가입한 첫 사람이 관리자가 돼요. 한 번 쓰면 닫혀요.</small>
        </label>
      )}
      <label className="field"><span>닉네임</span>
        <input type="text" maxLength={12} autoComplete="username webauthn" placeholder="예: 납땜하는곰" value={nick} onChange={(e) => { setNick(e.target.value.trim()); setErr(""); }} autoFocus={!setup} />
        <small className="hint">글과 댓글에는 닉네임만 보여요.</small>
      </label>
      <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />이용 규칙과 <Link href="/privacy">개인정보처리방침</Link>에 동의해요 (필수)</label>
      {!supported && <p className="err">이 브라우저는 패스키를 쓸 수 없어요. 최신 Safari, Chrome, Edge, Firefox에서 열어 주세요.</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn solid" disabled={busy || !supported || !nick || !agree || (setup && code.length < 8)}>{busy ? "패스키 만드는 중…" : "패스키 만들고 가입"}</button></div>
      <p className="hint">비밀번호 대신 이 기기의 지문·얼굴·화면 잠금으로 로그인해요. iCloud 키체인이나 Google 비밀번호 관리자에 저장하면 다른 기기에서도 쓸 수 있어요.</p>
    </form>
  );
}

/** 내 정보: 패스키 목록, 이 기기에 더하기, 지우기 */
export function PasskeyManager({ keys, prompt }: { keys: { id: string; name: string; createdAt: string; usedAt?: string; here: boolean }[]; prompt: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const d = (iso?: string) => (iso ? iso.slice(0, 10).replace(/-/g, ".") : "");
  async function add() {
    setErr(""); setBusy(true);
    try {
      const opts = await post({ action: "add-options" });
      if (opts.error) throw new Error(opts.error);
      const response = await startRegistration({ optionsJSON: opts as never });
      const r = await post({ action: "register", response, name: deviceName() });
      if (r.error) throw new Error(r.error);
      if (Array.isArray(r.recovery)) setCodes(r.recovery as string[]); else router.refresh();
    } catch (e) { if (!cancelled(e)) setErr((e as Error).message || "패스키를 더하지 못했어요."); }
    setBusy(false);
  }
  async function remove(id: string) {
    if (!confirm("이 패스키를 지울까요? 그 기기로는 더 로그인할 수 없어요.")) return;
    const r = await post({ action: "remove", id });
    if (r.error) setErr(r.error); else router.refresh();
  }
  if (codes) return <RecoveryCodes codes={codes} label="확인" onDone={() => { setCodes(null); router.refresh(); }} />;
  return (
    <div className="pk-manage">
      {prompt && <div className="banner warn"><span>복구 코드로 들어왔어요. 이 기기에 새 패스키를 만들어 두세요.</span></div>}
      {keys.length ? (
        <ul className="pk-list">
          {keys.map((k) => (
            <li key={k.id}>
              <b>{k.name}</b>{!k.here && <span className="hint"> (다른 주소에서 만든 것)</span>}
              <span className="hint">{d(k.createdAt)} 만듦{k.usedAt ? ` · ${d(k.usedAt)} 마지막 사용` : ""}</span>
              <button type="button" className="btn quiet danger-text" onClick={() => remove(k.id)}>지우기</button>
            </li>
          ))}
        </ul>
      ) : <p className="hint">아직 패스키가 없어요. 만들어 두면 이 기기의 지문·얼굴·화면 잠금으로 로그인할 수 있어요.</p>}
      <div className="btn-row"><button type="button" className={`btn${prompt || !keys.length ? " solid" : ""}`} disabled={busy} onClick={add}>{busy ? "만드는 중…" : "이 기기에 패스키 만들기"}</button></div>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
