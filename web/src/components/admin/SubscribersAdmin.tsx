"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MailSetup } from "./MailSetup";

type Status = { production: boolean; verified: boolean; dkim: string; quota?: number; sent24?: number; error?: string };

/* 관리 > 구독: 구독자 수, 이메일 발송 준비 상태(도메인 인증, AWS 승인), 켜기, 시험 메일 */
export function SubscribersAdmin({ init, status, domain, counts, adminEmail, oneClick = false }: { init: { on: boolean; from: string }; status: Status; domain: string; counts: { mails: number; pushes: number }; adminEmail: string; oneClick?: boolean }) {
  const router = useRouter();
  const [s, setS] = useState(init);
  const [busy, setBusy] = useState("");
  const [testTo, setTestTo] = useState(adminEmail);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const call = async (body: Record<string, unknown>, ok: (j: { to?: string }) => string) => {
    setBusy(String(body.action ?? "save")); setMsg(null);
    const r = await fetch("/api/admin/mail", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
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
        <h2 id="subCount">구독자</h2>
        <div className="sub-counts">
          <div><b className="num">{counts.pushes.toLocaleString("ko-KR")}</b><span>웹 푸시 기기</span></div>
          <div><b className="num">{counts.mails.toLocaleString("ko-KR")}</b><span>이메일(확인 끝남)</span></div>
        </div>
        <p className="hint">웹 푸시는 따로 켤 필요 없이 글 아래 &ldquo;새 글 받기&rdquo; 칸에 늘 보여요. 회원이 켜면 답글·언급 알림도 그 기기로 가요.</p>
      </section>

      <section className="seo-sec" aria-labelledby="mailSteps">
        <h2 id="mailSteps">이메일 발송 준비</h2>
        {oneClick ? <MailSetup adminEmail={adminEmail} /> : <>
        {status.error && <p className="err">발송 상태를 읽지 못했어요({status.error}). 서버 배포(terraform apply)를 마쳤는지 확인해 주세요.</p>}
        <ol className="mail-steps">
          {step(status.verified, "도메인 인증(DKIM)", status.verified ? `${domain} 이름으로 보낼 수 있어요.` : <>도메인 설정에 CNAME 레코드 3개가 필요해요. Route 53을 쓰면 배포할 때 자동으로 들어가요(mail_route53 = true). 다른 곳에서 도메인을 관리하면 <code>terraform output mail_dkim_records</code>의 레코드를 넣어 주세요. 지금 상태: {status.dkim}</>)}
          {step(status.production, "AWS 발송 승인", status.production ? `승인됐어요. 하루 ${status.quota?.toLocaleString("ko-KR") ?? "-"}통까지 보낼 수 있어요(지난 24시간 ${status.sent24 ?? 0}통).` : <>처음에는 &ldquo;샌드박스&rdquo;라서 SES에서 인증한 주소로만 보내져요. AWS 콘솔 &gt; Amazon SES &gt; 계정 대시보드에서 <b>프로덕션 액세스 요청</b>을 해 주세요. 용도는 &ldquo;블로그 새 글 알림, 이중 확인 구독, 한 번 눌러 수신 거부&rdquo;라고 쓰면 돼요. 보통 하루 안에 답이 와요.</>)}
          {step(s.on && ready, "이메일 구독 켜기", "켜면 글 아래 구독 칸에 메일 주소 입력이 나타나요.")}
        </ol></>}
      </section>

      <section className="seo-sec" aria-labelledby="mailSet">
        <h2 id="mailSet">설정</h2>
        <label className="field"><span>보내는 주소</span>
          <div className="mail-from"><input type="text" value={s.from} spellCheck={false} onChange={(e) => setS({ ...s, from: e.target.value.toLowerCase() })} /><span>@{domain}</span></div>
          <small className="hint">받는 메일함에 보이는 주소예요. 답장은 받지 않아요.</small>
        </label>
        <label className="check"><input type="checkbox" checked={s.on} onChange={(e) => setS({ ...s, on: e.target.checked })} />이메일 구독 받기{!ready && " (발송 준비가 끝나기 전에 켜면 확인 메일이 가지 않을 수 있어요)"}</label>
        <label className="field"><span>시험 메일 받을 주소</span><input type="email" value={testTo} placeholder="you@example.com" onChange={(e) => setTestTo(e.target.value.trim())} /></label>
        <div className="btn-row">
          <button type="button" className="btn solid" disabled={!!busy} onClick={() => call({ on: s.on, from: s.from }, () => (s.on ? "저장했어요. 글 아래에 메일 구독 칸이 보여요." : "저장했어요."))}>{busy === "save" ? "저장하는 중…" : "저장"}</button>
          <button type="button" className="btn" disabled={!!busy || !status.verified} onClick={() => call({ action: "test", to: testTo }, (j) => `${j.to}로 시험 메일을 보냈어요. 스팸함도 확인해 주세요.`)}>{busy === "test" ? "보내는 중…" : "시험 메일 보내기"}</button>
        </div>
        {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      </section>
    </div>
  );
}
