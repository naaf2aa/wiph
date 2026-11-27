"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PolishReview } from "./Polish";

/* 글쓰기 화면의 "AI로 쓰기". 초안 / 이어 쓰기 / 다듬기. 결과를 먼저 보여 주고, 확인하면 본문에 넣는다.
   생성은 서버의 별도 작업(AI Lambda)이 하고, 여기서는 2초마다 결과를 확인한다(최대 5분). */
type Mode = "draft" | "continue" | "polish";
const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "draft", label: "초안", hint: "무엇에 대해 어떤 글을 쓸지 적어 주세요. 커서 자리에 넣어요." },
  { id: "continue", label: "이어 쓰기", hint: "지금 본문 뒤에 이어질 내용을 써요. 원하는 방향이 있으면 적어 주세요." },
  { id: "polish", label: "다듬기", hint: "지금 본문을 읽기 쉽게 고쳐요. 바뀐 문단만 골라 넣을 수 있어요. 바라는 점이 있으면 적어 주세요." },
];

export function AiPanel({ board, body, title, onInsert, onReplace }: { board?: string; body: string; title: string; onInsert: (md: string) => void; onReplace: (md: string) => void }) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState<{ ok: boolean; name?: string } | null>(null);
  const [mode, setMode] = useState<Mode>("draft");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; truncated?: boolean; orig: string } | null>(null);
  const [err, setErr] = useState("");
  const stop = useRef(false);

  useEffect(() => {
    if (!open || ready) return;
    fetch("/api/ai").then((r) => r.json()).then((j) => setReady({ ok: !!j.ready, name: j.name })).catch(() => setReady({ ok: false }));
  }, [open, ready]);
  useEffect(() => () => { stop.current = true; }, []);

  async function run() {
    setBusy(true); setErr(""); setResult(null); stop.current = false;
    const orig = body;
    try {
      const r = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "run", board, mode, prompt, title, context: mode === "draft" ? "" : body }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      const until = Date.now() + 5 * 60_000;
      while (!stop.current && Date.now() < until) {
        await new Promise((ok) => setTimeout(ok, 2000));
        const s = await (await fetch(`/api/ai?job=${j.job}`)).json();
        if (s.status === "done") { setResult({ text: s.text, truncated: s.truncated, orig }); break; }
        if (s.status === "error") throw new Error(s.error);
      }
      if (!stop.current && Date.now() >= until) throw new Error("시간이 너무 오래 걸려요. 요청을 줄여 다시 시도해 주세요.");
    } catch (e) { setErr((e as Error).message || "AI 글을 받지 못했어요."); }
    setBusy(false);
  }

  if (!open) return <button type="button" className="btn quiet ai-open" onClick={() => setOpen(true)}>AI로 쓰기</button>;
  return (
    <section className="ai-panel" aria-label="AI로 쓰기">
      <div className="ai-head">
        <b>AI로 쓰기</b>{ready?.name && <span className="hint">{ready.name}</span>}
        <button type="button" className="btn quiet" onClick={() => { stop.current = true; setOpen(false); }}>닫기</button>
      </div>
      {ready && !ready.ok ? (
        <p className="hint">AI 연결이 없어요. <Link href="/me#ai">내 정보 &gt; AI 연결</Link>에서 내 API 키를 넣으면 쓸 수 있어요. 요금은 그 키의 계정으로 나가요.</p>
      ) : (
        <>
          <div className="seg" role="radiogroup" aria-label="AI 작업">
            {MODES.map((m) => <label key={m.id}><input type="radio" name="aimode" checked={mode === m.id} onChange={() => { setMode(m.id); setResult(null); }} /><span>{m.label}</span></label>)}
          </div>
          <textarea className="ai-prompt" rows={3} maxLength={4000} value={prompt} placeholder={MODES.find((m) => m.id === mode)!.hint} onChange={(e) => setPrompt(e.target.value)} />
          <div className="btn-row">
            <button type="button" className="btn solid" disabled={busy || ready === null} onClick={run}>{busy ? "쓰는 중… (길면 1~2분)" : "만들기"}</button>
            {busy && <button type="button" className="btn quiet" onClick={() => { stop.current = true; setBusy(false); }}>그만 기다리기</button>}
          </div>
          {err && <p className="err" role="alert">{err}</p>}
          {result && mode === "polish" && (
            <PolishReview orig={result.orig} next={result.text.trim()} truncated={result.truncated} onApply={(md) => { onReplace(md); setResult(null); }} onDiscard={() => setResult(null)} />
          )}
          {result && mode !== "polish" && (
            <div className="ai-result">
              <pre>{result.text}</pre>
              {result.truncated && <p className="hint">결과가 길어 중간에 끊겼어요.</p>}
              <div className="btn-row">
                <button type="button" className="btn solid" onClick={() => { onInsert(result.text); setResult(null); }}>본문에 넣기</button>
                <button type="button" className="btn quiet" onClick={run} disabled={busy}>다시 만들기</button>
              </div>
              <p className="hint">AI가 쓴 글은 사실과 다를 수 있어요. 올리기 전에 꼭 읽고 고쳐 주세요.</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
