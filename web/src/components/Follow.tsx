"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

/* 새 글 받기: 브라우저 알림(웹 푸시)과 이메일 구독.
   - 웹 푸시: 이 기기·이 브라우저에만. 아이폰은 사이트를 홈 화면에 추가한 뒤에 켤 수 있다.
   - 이메일: 관리자가 켰을 때만 보인다. 확인 메일의 버튼을 눌러야 구독이 끝난다. */
type PushState = "unsupported" | "ios-home" | "off" | "on" | "denied" | "busy";
const b64 = (s: string) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}
function pushSupport(): PushState {
  if (typeof window === "undefined") return "busy";
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return ios && !standalone ? "ios-home" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  return "off";
}

/** 이 기기의 웹 푸시 상태와 켜기·끄기 */
export function usePush(member: boolean) {
  const [st, setSt] = useState<PushState>("busy");
  const [prefs, setPrefs] = useState({ posts: true, replies: member });
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    (async () => {
      const base = pushSupport();
      if (base !== "off") { if (live) setSt(base); return; }
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (!sub) { if (live) setSt("off"); return; }
      const j = await fetch(`/api/push?endpoint=${encodeURIComponent(sub.endpoint)}`).then((r) => r.json()).catch(() => null);
      if (!live) return;
      if (j?.sub) { setPrefs({ posts: j.sub.posts, replies: j.sub.replies }); setSt("on"); } else setSt("off");
    })().catch(() => live && setSt("unsupported"));
    return () => { live = false; };
  }, []);
  const turnOn = async (p = prefs) => {
    setSt("busy"); setErr("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setSt(perm === "denied" ? "denied" : "off"); return; }
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const { key } = await fetch("/api/push").then((r) => r.json());
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) }));
      const r = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: sub.toJSON(), ...p }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setPrefs({ posts: j.posts, replies: j.replies }); setSt("on");
    } catch (e) { setErr((e as Error).message || "알림을 켜지 못했어요."); setSt("off"); }
  };
  const turnOff = async () => {
    setSt("busy");
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "unsubscribe", endpoint: sub.endpoint }) }).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
    setSt("off");
  };
  return { st, prefs, err, turnOn, turnOff, setPrefs };
}

const PUSH_NOTE: Partial<Record<PushState, string>> = {
  "ios-home": "아이폰은 공유 버튼 > 홈 화면에 추가로 사이트를 홈 화면에 둔 뒤, 거기서 열면 알림을 켤 수 있어요.",
  unsupported: "이 브라우저는 알림을 받을 수 없어요.",
  denied: "브라우저에서 이 사이트 알림을 막아 두었어요. 주소창의 사이트 설정에서 알림을 허용해 주세요.",
};

/** 글 아래 "새 글 받기" 칸 */
export function FollowBox({ siteName, mail, member }: { siteName: string; mail: boolean; member: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) return (
    <div className="follow-toggle">
      <button type="button" className="btn" aria-expanded="false" onClick={() => setOpen(true)}><Icon name="bell" />새 글 알림 받기</button>
    </div>
  );
  return <FollowPanel siteName={siteName} mail={mail} member={member} onClose={() => setOpen(false)} />;
}

/** 펼친 "새 글 받기" 칸: 브라우저 알림, 메일 */
function FollowPanel({ siteName, mail, member, onClose }: { siteName: string; mail: boolean; member: boolean; onClose: () => void }) {
  const push = usePush(member);
  const [email, setEmail] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const subscribe = async () => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, agree }) });
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    setBusy(false);
    if (!r.ok) { setMsg({ text: j.error, err: true }); return; }
    setMsg({ text: `${email}로 확인 메일을 보냈어요. 메일의 '구독 확인하기'를 누르면 끝나요. 안 보이면 스팸함도 봐 주세요.` }); setEmail("");
  };
  return (
    <section className="follow" aria-labelledby="followH">
      <div className="follow-head">
        <h2 id="followH"><Icon name="bell" />{siteName}의 새 글 받기</h2>
        <button type="button" className="btn quiet" aria-expanded="true" onClick={onClose}>접기</button>
      </div>
      <div className="follow-row">
        <div className="follow-push">
          {push.st === "on" ? (
            <><span className="follow-on">이 기기로 새 글 알림을 받고 있어요.</span><button type="button" className="btn quiet" onClick={push.turnOff}>끄기</button></>
          ) : PUSH_NOTE[push.st] ? <span className="hint">{PUSH_NOTE[push.st]}</span> : (
            <button type="button" className="btn" disabled={push.st === "busy"} onClick={() => push.turnOn()}>{push.st === "busy" ? "확인하는 중…" : "브라우저 알림 켜기"}</button>
          )}
          {push.err && <span className="err">{push.err}</span>}
        </div>
        {mail && (
          <form className="follow-mail" noValidate onSubmit={(e) => { e.preventDefault(); subscribe(); }}>
            <div className="follow-mail-row">
              <input type="email" value={email} autoComplete="email" placeholder="메일 주소" aria-label="메일 주소" onChange={(e) => setEmail(e.target.value)} />
              <button type="submit" className="btn solid" disabled={busy || !email || !agree}>{busy ? "보내는 중…" : "메일로 받기"}</button>
            </div>
            <label className="check follow-agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>새 글 알림을 보내려고 메일 주소를 모으는 데 동의해요. 메일마다 있는 &lsquo;그만 받기&rsquo;로 언제든 끊을 수 있고, 끊으면 주소를 바로 지워요. <Link href="/privacy">개인정보처리방침</Link></span></label>
          </form>
        )}
      </div>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
    </section>
  );
}

/** 내 정보 > 알림: 이 기기의 웹 푸시(새 글, 답글·언급) */
export function DevicePush() {
  const push = usePush(true);
  const save = (p: { posts: boolean; replies: boolean }) => { push.setPrefs(p); push.turnOn(p); };
  if (PUSH_NOTE[push.st]) return <p className="hint">{PUSH_NOTE[push.st]}</p>;
  return (
    <div className="device-push">
      {push.st === "on" ? <>
        <label className="check"><input type="checkbox" checked={push.prefs.posts} onChange={(e) => save({ ...push.prefs, posts: e.target.checked })} />새 글</label>
        <label className="check"><input type="checkbox" checked={push.prefs.replies} onChange={(e) => save({ ...push.prefs, replies: e.target.checked })} />내 글의 댓글, 답글, 나를 부른 댓글</label>
        <button type="button" className="btn quiet" onClick={push.turnOff}>이 기기 알림 끄기</button>
      </> : <button type="button" className="btn" disabled={push.st === "busy"} onClick={() => push.turnOn({ posts: true, replies: true })}>{push.st === "busy" ? "확인하는 중…" : "이 기기에서 알림 켜기"}</button>}
      {push.err && <span className="err">{push.err}</span>}
    </div>
  );
}

/** 메일 링크로 온 화면의 확인·해지 버튼 */
export function SubscribeAction({ kind, token, email }: { kind: "confirm" | "unsub"; token: string; email: string }) {
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await fetch("/api/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(kind === "confirm" ? { confirm: token } : { unsub: token }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setDone(r.ok ? (kind === "confirm" ? "구독을 마쳤어요. 새 글이 올라오면 메일로 알려 드릴게요." : "구독을 끊고 메일 주소를 지웠어요.") : j.error ?? "처리하지 못했어요.");
  };
  if (done) return <p className="lead" role="status">{done} <Link href="/">첫 화면으로</Link></p>;
  return (
    <>
      <p className="lead"><b>{email}</b> {kind === "confirm" ? "주소로 새 글 알림을 받을까요?" : "주소로 오는 새 글 알림을 그만 받을까요?"}</p>
      <button type="button" className={`btn ${kind === "confirm" ? "solid" : "danger"}`} disabled={busy} onClick={go}>{kind === "confirm" ? "구독 확인하기" : "그만 받기"}</button>
    </>
  );
}
