"use client";

import { useEffect, useRef, useState } from "react";

type Rel = { version: string; date?: string; notes: string[] };
type Dep = { state?: string; version?: string; step?: string; error?: string | null };

/* 관리 > 업데이트(원클릭 설치): 새 버전 바뀐 점 → 업데이트 → 단계 보기(3초마다). 틀이 바뀐 판은 AWS 콘솔 스택 업데이트 안내 */
export function UpdateAdmin({ current, latest, releases, needStack, stackLink, init }: { current: string; latest: string | null; releases: Rel[]; needStack: boolean; stackLink: string | null; init: Dep }) {
  const [dep, setDep] = useState<Dep>(init);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const running = dep.state === "queued" || dep.state === "running";
  useEffect(() => {
    if (!running) return;
    timer.current = window.setInterval(async () => {
      const j = await fetch("/api/admin/update").then((r) => r.json()).catch(() => null);
      if (j?.deploy) setDep(j.deploy);
      if (j?.deploy?.state === "done") window.setTimeout(() => location.reload(), 4000);
    }, 3000);
    return () => window.clearInterval(timer.current);
  }, [running]);
  async function start() {
    if (!latest || !confirm(`${latest}로 업데이트할까요? 몇 분 걸리고, 그동안 사이트는 그대로 열려 있어요.`)) return;
    setBusy(true); setErr("");
    const r = await fetch("/api/admin/update", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: latest }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.status === 409 && j.needStack) { setErr("이 버전은 설치 틀도 바뀌어요. 아래 안내대로 AWS 콘솔에서 올려 주세요."); return; }
    if (!r.ok) { setErr(j.error ?? "시작하지 못했어요."); return; }
    setDep({ state: "queued", version: latest, step: "시작하는 중" });
  }
  return (
    <div className="update-admin">
      <section className="admin-box">
        <h2>버전</h2>
        <p>지금 <b className="num">{current}</b>{latest && latest !== current ? <> · 새 버전 <b className="num">{latest}</b></> : " · 최신 버전이에요"}</p>
        {releases.map((r) => (
          <div key={r.version} className="un-rel">
            <h3>{r.version} {r.date && <small className="hint num">{r.date}</small>}</h3>
            <ul>{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        ))}
        {latest && latest !== current && !needStack && (
          <div className="btn-row">
            <button type="button" className="btn solid" disabled={busy || running} onClick={start}>{running ? "업데이트하는 중…" : `${latest}로 업데이트`}</button>
          </div>
        )}
        {running && <p className="hint" role="status">{dep.step} · 끝나면 이 화면이 새로 고쳐져요. 창을 닫아도 계속돼요.</p>}
        {dep.state === "done" && dep.version === current && <p className="hint" role="status">{current}로 업데이트했어요.</p>}
        {dep.state === "error" && <p className="err" role="alert">업데이트하지 못했어요: {dep.error}</p>}
        {err && <p className="err" role="alert">{err}</p>}
      </section>
      {needStack && latest && (
        <section className="admin-box">
          <h2>설치 틀 업데이트</h2>
          <p className="hint">이 버전은 AWS 자원(함수·권한 등)도 조금 바뀌어요. 그래서 이 화면이 아니라 AWS 콘솔에서 올려요. 설정과 글은 그대로예요.</p>
          <ol className="steps">
            <li>아래 단추로 AWS 콘솔을 열고 로그인해요.</li>
            <li>&ldquo;기존 템플릿 바꾸기&rdquo;에 새 틀 주소가 들어가 있어요. 다음을 눌러요.</li>
            <li>매개변수는 바꾸지 말고 다음 → 맨 아래 &ldquo;IAM 리소스를 만들 수 있음을 승인&rdquo;을 체크하고 제출해요.</li>
            <li>10분쯤 뒤 상태가 UPDATE_COMPLETE가 되면 끝이에요.</li>
          </ol>
          {stackLink && <a className="btn solid" href={stackLink} target="_blank" rel="noopener noreferrer">AWS 콘솔에서 업데이트</a>}
        </section>
      )}
    </div>
  );
}
