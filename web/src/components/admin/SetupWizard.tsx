"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SetupBoard, SetupCat, SetupPlan } from "@/lib/setup";
import type { SiteType } from "@/lib/settings";

const TYPES: { id: SiteType; name: string; desc: string }[] = [
  { id: "blog", name: "블로그", desc: "내 글과 사진이 중심이에요. 방문자는 읽고 댓글을 달아요." },
  { id: "community", name: "커뮤니티", desc: "회원들이 게시판에 글을 쓰고 이야기를 나눠요. 운영 소식은 따로 올려요." },
  { id: "mixed", name: "혼합형", desc: "내 블로그에 회원 게시판을 함께 둬요." },
];
const WRITE: Record<string, string> = { new: "새내기부터", member: "정회원부터", staff: "운영진만", admin: "관리자만" };

/* 설치 마법사: 1) 운영 형태 2) 만들 카테고리·게시판 3) 회원 규칙과 사용량 보내기 */
export function SetupWizard({ presets, defaults }: { presets: Record<SiteType, { cats: SetupCat[]; boards: SetupBoard[] }>; defaults: { name: string; operator: string; contact: string } }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [type, setType] = useState<SiteType | null>(null);
  const [info, setInfo] = useState(defaults);
  const [cats, setCats] = useState<SetupCat[]>([]);
  const [boards, setBoards] = useState<SetupBoard[]>([]);
  const [promote, setPromote] = useState(true);
  const [telemetry, setTelemetry] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = (t: SiteType) => { setType(t); setCats(presets[t].cats.map((c) => ({ ...c }))); setBoards(presets[t].boards.map((b) => ({ ...b }))); };
  const hasBoards = boards.some((b) => b.on);

  async function finish() {
    if (!type) return;
    setBusy(true); setMsg(null);
    const plan: SetupPlan = { type, cats, boards, promote: hasBoards && promote, telemetry, site: info };
    const r = await fetch("/api/admin/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(plan) });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) { setMsg(j.error ?? "설정하지 못했어요."); return; }
    router.push("/admin/write");
    router.refresh();
  }

  return (
    <div className="setup">
      <p className="setup-step">단계 {step} / 3</p>
      {step === 1 && (
        <>
          <h1>사이트를 소개해 주세요</h1>
          <div className="setup-info">
            <label className="field"><span>사이트 이름</span><input type="text" maxLength={30} value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} /></label>
            <div className="form-row">
              <label className="field"><span>운영자 이름</span><input type="text" maxLength={30} value={info.operator} placeholder="바닥글과 처리방침에 나와요" onChange={(e) => setInfo({ ...info, operator: e.target.value })} /></label>
              <label className="field"><span>연락 메일</span><input type="email" maxLength={120} value={info.contact} placeholder="개인정보 문의처" onChange={(e) => setInfo({ ...info, contact: e.target.value })} /></label>
            </div>
            <small className="hint">나중에 관리 &gt; 사이트에서 바꿀 수 있어요.</small>
          </div>
          <h2 className="setup-h2">어떤 사이트를 운영할까요?</h2>
          <p className="lead">고른 형태에 맞춰 첫 카테고리와 게시판, 메뉴를 만들어 드려요. 나중에 언제든 바꿀 수 있어요.</p>
          <div className="setup-types" role="radiogroup" aria-label="운영 형태">
            {TYPES.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={type === t.id} className="setup-type" onClick={() => pick(t.id)}>
                <b>{t.name}</b><span>{t.desc}</span>
              </button>
            ))}
          </div>
          <div className="btn-row"><button type="button" className="btn solid" disabled={!type || !info.name.trim()} onClick={() => setStep(2)}>다음</button></div>
        </>
      )}
      {step === 2 && (
        <>
          <h1>이렇게 만들어 드릴게요</h1>
          <p className="lead">이름은 지금 바꿔도 되고, 필요 없는 것은 체크를 끄면 돼요. 주소는 영문 소문자, 숫자, 하이픈으로 정해요.</p>
          <h2>블로그 카테고리 <small className="hint">내가 쓰는 글</small></h2>
          <ul className="setup-list">
            {cats.map((c, i) => (
              <li key={c.id}>
                <label className="check"><input type="checkbox" checked={c.on} onChange={(e) => setCats(cats.map((x, k) => (k === i ? { ...x, on: e.target.checked } : x)))} /><span className="sr-only">{c.name} 만들기</span></label>
                <input type="text" value={c.name} maxLength={30} aria-label="카테고리 이름" onChange={(e) => setCats(cats.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
                <input type="text" value={c.id} maxLength={64} aria-label="카테고리 주소" className="mono" onChange={(e) => setCats(cats.map((x, k) => (k === i ? { ...x, id: e.target.value.toLowerCase() } : x)))} />
                <span className="hint">{c.view === "gallery" ? "사진 격자" : "글 목록"}</span>
              </li>
            ))}
          </ul>
          <h2>게시판 <small className="hint">회원이 쓰는 글</small></h2>
          <ul className="setup-list">
            {boards.map((b, i) => (
              <li key={b.id}>
                <label className="check"><input type="checkbox" checked={b.on} onChange={(e) => setBoards(boards.map((x, k) => (k === i ? { ...x, on: e.target.checked } : x)))} /><span className="sr-only">{b.name} 만들기</span></label>
                <input type="text" value={b.name} maxLength={30} aria-label="게시판 이름" onChange={(e) => setBoards(boards.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
                <input type="text" value={b.id} maxLength={64} aria-label="게시판 주소" className="mono" onChange={(e) => setBoards(boards.map((x, k) => (k === i ? { ...x, id: e.target.value.toLowerCase() } : x)))} />
                <span className="hint">쓰기: {WRITE[b.write]}</span>
              </li>
            ))}
          </ul>
          <div className="btn-row"><button type="button" className="btn quiet" onClick={() => setStep(1)}>이전</button><button type="button" className="btn solid" onClick={() => setStep(3)}>다음</button></div>
        </>
      )}
      {step === 3 && (
        <>
          <h1>마지막으로 두 가지만</h1>
          {hasBoards && (
            <section className="field">
              <h2>새 회원 자동 승급</h2>
              <label className="check"><input type="checkbox" checked={promote} onChange={(e) => setPromote(e.target.checked)} />첫 댓글로부터 7일이 지나고 댓글을 5개 이상 단 새내기를 정회원으로 올려요</label>
              <p className="hint">기준은 관리 &gt; 회원에서 바꿀 수 있어요. 끄면 등급은 직접 올려요.</p>
            </section>
          )}
          <section className="field">
            <h2>사용량 보내기</h2>
            <label className="check"><input type="checkbox" checked={telemetry} onChange={(e) => setTelemetry(e.target.checked)} />제작자에게 설치 사실과 익명 사용량을 보내요</label>
            <p className="hint">보내는 것: 설치 번호(무작위), 버전, 사이트 주소, 운영 형태, 글·카테고리·게시판 개수. 회원 정보와 글 내용은 보내지 않아요. 관리 &gt; 백업에서 언제든 끌 수 있어요.</p>
          </section>
          <div className="btn-row"><button type="button" className="btn quiet" disabled={busy} onClick={() => setStep(2)}>이전</button><button type="button" className="btn solid" disabled={busy} onClick={finish}>{busy ? "만드는 중…" : "사이트 만들기"}</button></div>
        </>
      )}
      {msg && <p className="err" role="alert">{msg}</p>}
    </div>
  );
}
