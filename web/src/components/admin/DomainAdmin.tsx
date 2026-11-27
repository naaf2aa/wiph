"use client";

import { useCallback, useEffect, useState } from "react";

type Rec = { name: string; type: string; value: string };
type St = { active: string | null; pending: string | null; applying?: string | null; lastError?: string | null; target: string | null; cert: string | null; records: Rec[]; stack: string | null; error?: string };
const CERT: Record<string, string> = { PENDING_VALIDATION: "DNS 확인 기다리는 중", ISSUED: "발급됨", FAILED: "실패", VALIDATION_TIMED_OUT: "시간 초과(72시간 안에 확인 못 함)" };

/* 관리 > 사이트 > 도메인(원클릭 설치): ① 도메인 넣기 → ② DNS 레코드 두 개 넣기 → ③ 연결 → ④ 새 주소로 로그인 넘기기 */
export function DomainAdmin() {
  const [st, setSt] = useState<St | null>(null);
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/domain"); const j = await r.json().catch(() => ({ error: "상태를 읽지 못했어요." }));
    if (!r.ok) setErr(j.error ?? "상태를 읽지 못했어요."); else setSt(j);
  }, []);
  useEffect(() => { const t = window.setTimeout(load, 0); return () => window.clearTimeout(t); }, [load]);
  const applying = !!st?.applying;
  useEffect(() => { if (!applying) return; const t = window.setInterval(load, 10000); return () => window.clearInterval(t); }, [applying, load]);
  const post = async (body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    const r = await fetch("/api/admin/domain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    setBusy(false);
    if (!r.ok) { setErr(j.error ?? "하지 못했어요."); return null; }
    return j;
  };
  const copy = (v: string) => navigator.clipboard?.writeText(v);
  if (!st) return <section className="admin-box"><h2>도메인</h2><p className="hint">{err || "불러오는 중…"}</p></section>;
  const recs: Rec[] = st.pending ? [...st.records.map((r) => ({ ...r, why: "인증서 확인" })), { name: st.pending, type: "CNAME", value: st.target ?? "", why: "사이트 주소" }] as (Rec & { why: string })[] : [];
  return (
    <section className="admin-box domain-admin">
      <h2>도메인</h2>
      <p className="hint">지금 주소: <b>{st.active ?? st.target}</b>{!st.active && " (CloudFront 기본 주소)"}</p>
      {applying && <p className="banner" role="status"><span>{st.applying} 연결하는 중이에요(10~20분). 끝나면 여기에 새 주소로 넘어가는 단추가 나와요. 상태: {st.stack}</span></p>}
      {st.lastError && !applying && <p className="err" role="alert">지난 연결이 되돌려졌어요: {st.lastError}</p>}
      {st.active && !applying && (
        <div className="dm-done">
          <p>도메인 <b>{st.active}</b>에 연결했어요. 패스키는 주소마다 따로라서, 새 주소로 넘어가 그 자리에서 패스키를 만들어 주세요.</p>
          <button type="button" className="btn solid" disabled={busy} onClick={async () => { const j = await post({ action: "transfer" }); if (j?.token) location.href = `https://${st.active}/api/auth/transfer?t=${j.token}`; }}>새 주소로 넘어가기</button>
        </div>
      )}
      {!applying && (
        <>
          <div className="dm-ask">
            <label className="field"><span>{st.active ? "다른 도메인으로 바꾸기" : "쓸 도메인"}</span><input type="text" inputMode="url" placeholder="blog.example.com" value={domain} onChange={(e) => setDomain(e.target.value.trim().toLowerCase())} /></label>
            <button type="button" className="btn" disabled={busy || domain.length < 4} onClick={async () => { const j = await post({ action: "request", domain }); if (j) setSt(j); }}>인증서 요청</button>
          </div>
          <p className="hint">루트 도메인(example.com)은 CNAME을 못 넣는 업체가 많아요. <b>blog.example.com</b>이나 <b>www.example.com</b>처럼 하위 주소를 권해요.</p>
        </>
      )}
      {st.pending && !applying && (
        <div className="dm-recs">
          <p>도메인을 산 곳(가비아, 후이즈, Cloudflare 등)의 DNS 관리 화면에 아래 두 레코드를 넣어 주세요. 인증서: <b>{CERT[st.cert ?? ""] ?? st.cert ?? "확인 중"}</b></p>
          <div className="dm-scroll"><table className="dm-table"><thead><tr><th>용도</th><th>종류</th><th>이름(호스트)</th><th>값</th></tr></thead><tbody>
            {recs.map((r) => (
              <tr key={r.name}><td>{(r as Rec & { why: string }).why}</td><td>{r.type}</td>
                <td><code>{r.name}</code> <button type="button" className="btn quiet" onClick={() => copy(r.name)}>복사</button></td>
                <td><code>{r.value}</code> <button type="button" className="btn quiet" onClick={() => copy(r.value)}>복사</button></td></tr>
            ))}
          </tbody></table></div>
          <p className="hint">이름 칸에 도메인 뒤쪽이 자동으로 붙는 업체는 앞부분만 넣어요. 넣고 5~30분 뒤에 인증서가 발급돼요.</p>
          <div className="btn-row">
            <button type="button" className="btn" disabled={busy} onClick={load}>상태 다시 보기</button>
            <button type="button" className="btn solid" disabled={busy || st.cert !== "ISSUED"} onClick={async () => { if (await post({ action: "apply" })) await load(); }}>연결하기</button>
          </div>
        </div>
      )}
      {err && <p className="err" role="alert">{err}</p>}
    </section>
  );
}
