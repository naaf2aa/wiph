"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Rec = { name: string; type: string; value: string };
type St = { domain: string | null; production: boolean; review: string | null; reviewCase: string | null; quota: number | null; identity: boolean; verified: boolean; dkim: string | null; records: Rec[] };

function Copy({ v }: { v: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" className="btn quiet" onClick={() => navigator.clipboard?.writeText(v).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}>{ok ? "복사함" : "복사"}</button>;
}

/* 관리 > 구독 > 메일 보내기 준비(원클릭 설치). ① 도메인 연결 ② 도메인 인증(DKIM, CNAME 3개) ③ AWS 발송 승인 신청 ④ 시험·켜기(아래 설정 칸) */
export function MailSetup({ adminEmail }: { adminEmail: string }) {
  const [st, setSt] = useState<St | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [email, setEmail] = useState(adminEmail);
  const [volume, setVolume] = useState("50");
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/mail-setup"); const j = await r.json().catch(() => ({ error: "상태를 읽지 못했어요." }));
    if (!r.ok) setErr(j.error ?? "상태를 읽지 못했어요."); else { setSt(j); setErr(""); }
  }, []);
  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);
  const post = async (body: Record<string, unknown>) => {
    setBusy(String(body.action)); setErr("");
    const r = await fetch("/api/admin/mail-setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    setBusy("");
    if (!r.ok) setErr(j.error ?? "하지 못했어요."); else setSt(j);
  };
  if (!st) return <p className="hint">{err || "발송 준비 상태를 불러오는 중…"}</p>;
  const pending = st.review === "PENDING";
  return (
    <div className="ms">
      <ol className="ms-steps">
        <li className={st.domain ? "done" : ""}>
          <b>도메인 연결</b>
          {st.domain ? <p className="hint">메일은 <b>{st.domain}</b> 이름으로 나가요(예: noreply@{st.domain}).</p>
            : <p className="hint">메일은 내 도메인 이름으로 보내야 받는 쪽에서 스팸으로 보지 않아요. 먼저 <Link href="/admin/site">관리 &gt; 사이트 &gt; 도메인</Link>에서 도메인을 연결해 주세요.</p>}
        </li>

        <li className={st.verified ? "done" : ""}>
          <b>도메인 인증(DKIM)</b>
          {!st.domain ? <p className="hint">도메인을 연결한 뒤에 할 수 있어요.</p> : st.verified ? <p className="hint">인증됐어요. 받는 메일함이 &ldquo;이 도메인이 보낸 메일이 맞다&rdquo;고 확인할 수 있어요.</p> : !st.identity ? (
            <>
              <p className="hint">AWS에 &ldquo;이 도메인으로 메일을 보내겠다&rdquo;고 등록하고, 도메인 주인이 맞다는 표시(DNS 레코드 3개)를 넣는 단계예요. 아래 단추를 누르면 넣을 레코드가 나와요.</p>
              <div className="btn-row"><button type="button" className="btn solid" disabled={!!busy} onClick={() => post({ action: "setup" })}>{busy === "setup" ? "만드는 중…" : "도메인 인증 시작"}</button></div>
            </>
          ) : (
            <>
              <p className="hint">도메인을 산 곳(가비아, 후이즈, Cloudflare 등)의 DNS 관리 화면에서 아래 <b>CNAME 레코드 3개</b>를 더해 주세요. 도메인을 연결할 때 넣은 레코드와 같은 방법이에요.</p>
              <div className="dm-scroll"><table className="dm-table"><thead><tr><th>종류</th><th>이름(호스트)</th><th>값</th></tr></thead><tbody>
                {st.records.map((r) => <tr key={r.name}><td>{r.type}</td><td><code>{r.name}</code> <Copy v={r.name} /></td><td><code>{r.value}</code> <Copy v={r.value} /></td></tr>)}
              </tbody></table></div>
              <ul className="ms-tips">
                <li>이름 칸에 도메인이 자동으로 붙는 업체(가비아 등)는 <code>._domainkey</code>까지만 넣어요. 예: <code>{st.records[0]?.name.replace(`.${st.domain}`, "")}</code></li>
                <li>Cloudflare를 쓰면 프록시(주황 구름)를 <b>끄고</b>(DNS only) 넣어요.</li>
                <li>넣고 보통 10분~1시간, 길면 하루 안에 인증돼요. 지금 상태: <b>{st.dkim === "PENDING" ? "확인 기다리는 중" : st.dkim === "FAILED" ? "실패(레코드를 다시 확인해 주세요)" : st.dkim ?? "-"}</b></li>
              </ul>
              <div className="btn-row"><button type="button" className="btn" disabled={!!busy} onClick={load}>상태 다시 보기</button></div>
            </>
          )}
        </li>

        <li className={st.production ? "done" : ""}>
          <b>AWS 발송 승인</b>
          {st.production ? <p className="hint">승인됐어요. 하루 {st.quota?.toLocaleString("ko-KR") ?? "-"}통까지 보낼 수 있어요.</p> : pending ? (
            <div className="hint ms-wait">
              <p><b>신청했어요. AWS가 검토하고 있어요</b>(보통 24시간 안). 결과는 아래 연락 메일과 AWS 계정 메일로 와요.</p>
              <p>AWS가 영어로 추가 질문을 보내기도 해요. 그때는 <a href="https://support.console.aws.amazon.com/support/home#/case/history" target="_blank" rel="noopener noreferrer">AWS Support 센터</a>의 해당 문의(케이스{st.reviewCase ? ` ${st.reviewCase}` : ""})에 답하면 돼요. &ldquo;개인 블로그이고, 구독한 사람에게만 새 글 알림을 보내며, 이중 확인과 한 번 눌러 수신 거부가 있다&rdquo;고 쓰면 돼요.</p>
              <div className="btn-row"><button type="button" className="btn" disabled={!!busy} onClick={load}>상태 다시 보기</button></div>
            </div>
          ) : (
            <>
              <p className="hint">처음 만든 AWS 계정은 스팸을 막으려고 &ldquo;연습 모드(샌드박스)&rdquo;예요. 이때는 미리 인증한 주소로만 메일이 가요. 구독자에게 보내려면 AWS에 발송 승인을 신청해야 해요. 아래 내용을 확인하고 신청하면 AWS에 영어로 된 신청서가 대신 들어가요.</p>
              {st.review === "DENIED" && <p className="err">지난 신청이 거절됐어요. AWS가 보낸 메일의 이유를 확인하고, Support 센터 케이스에 답하거나 내용을 고쳐 다시 신청해 주세요.</p>}
              <div className="form-row">
                <label className="field"><span>연락받을 메일</span><input type="email" value={email} placeholder="you@example.com" onChange={(e) => setEmail(e.target.value.trim())} /><small className="hint">AWS가 결과와 질문을 보내는 주소예요.</small></label>
                <label className="field"><span>하루에 보낼 메일 수(예상)</span><input type="number" min={1} max={10000} value={volume} onChange={(e) => setVolume(e.target.value)} /><small className="hint">구독자 수 정도면 돼요. 크게 쓰면 심사가 까다로워져요.</small></label>
              </div>
              <details className="ms-letter">
                <summary>AWS에 보낼 신청 내용 보기</summary>
                <p className="hint">한국어 요약: 개인 블로그({st.domain ?? "내 도메인"})이고, ① 구독 칸에 메일을 넣은 사람에게 확인 메일 한 번, ② 확인을 마친 구독자에게만 새 글 알림을 보낸다. 모든 메일에 한 번 눌러 수신 거부가 있고, 반송·스팸 신고 주소는 자동으로 막는다. 메일 목록을 사거나 가져오지 않는다. 하루 {volume || "50"}통 안팎.</p>
              </details>
              <div className="btn-row"><button type="button" className="btn solid" disabled={!!busy || !st.domain || !email} onClick={() => post({ action: "request", email, volume: Number(volume) })}>{busy === "request" ? "신청하는 중…" : "발송 승인 신청"}</button></div>
              {!st.verified && st.domain && <p className="hint">도메인 인증이 끝나기 전에 신청해도 돼요. 다만 인증까지 마쳐 두면 승인이 더 잘 나요.</p>}
            </>
          )}
        </li>

        <li className={st.verified && st.production ? "done" : ""}>
          <b>시험 메일 보내고 켜기</b>
          <p className="hint">위 두 단계가 끝나면 아래 &ldquo;설정&rdquo;에서 시험 메일을 보내 보고, &ldquo;이메일 구독 받기&rdquo;를 켜요. 그러면 글 아래 구독 칸에 메일 주소 입력이 나타나요.</p>
        </li>
      </ol>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
