"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { runAiJob } from "@/lib/ai-client";
import { applyHunks, blocks, diffBlocks, lostTokens } from "@/lib/draft-diff";

/* AI로 다듬기 결과 검토: 바뀐 문단마다 원래 / 다듬은 글을 나란히 보이고, 고른 곳만 본문에 넣는다.
   관리 글쓰기(블로그 글·페이지)와 게시판 글쓰기의 "다듬기"가 같이 쓴다. */
export function PolishReview({ orig, next, truncated, onApply, onDiscard }: { orig: string; next: string; truncated?: boolean; onApply: (md: string) => void; onDiscard: () => void }) {
  const hunks = useMemo(() => diffBlocks(blocks(orig), blocks(next)), [orig, next]);
  const [chosen, setChosen] = useState<Set<number>>(() => new Set(hunks.map((_, k) => k)));
  const a = blocks(orig), b = blocks(next);
  const same = a.join("\n\n") === b.join("\n\n");
  const tooLong = !same && hunks.length === 0; // 너무 길어 문단 비교를 못 했을 때는 통째로만
  const merged = tooLong ? next : applyHunks(orig, next, hunks, chosen);
  const lost = lostTokens(orig, merged);
  const toggle = (k: number) => setChosen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  if (same) return (
    <div className="pol-review">
      <p className="hint">고칠 곳을 찾지 못했어요. 정도를 바꾸거나 요청을 적어 다시 해 보세요.</p>
      <div className="btn-row"><button type="button" className="btn quiet" onClick={onDiscard}>닫기</button></div>
    </div>
  );
  return (
    <div className="pol-review">
      <p className="pol-sum">{tooLong ? "글이 길어 문단별로 비교하지 못했어요. 통째로만 바꿀 수 있어요." : <>바뀐 곳 <b>{hunks.length}</b>곳 · 넣을 곳 <b>{chosen.size}</b>곳</>}</p>
      {!tooLong && (
        <ol className="pol-list">
          {hunks.map((h, k) => {
            const before = a.slice(h.oldStart, h.oldStart + h.oldLen).join("\n\n"), after = b.slice(h.newStart, h.newStart + h.newLen).join("\n\n");
            const on = chosen.has(k);
            return (
              <li key={k} className={on ? "on" : undefined}>
                <label className="pol-pick"><input type="checkbox" checked={on} onChange={() => toggle(k)} /><span>{on ? "다듬은 글로" : "원래대로"}</span></label>
                <div className="pol-pair">
                  <div className="pol-old"><span className="pol-tag">원래</span>{before ? <p>{before}</p> : <p className="hint">(없음, 새로 생긴 문단)</p>}</div>
                  <div className="pol-new"><span className="pol-tag">다듬은 글</span>{after ? <p>{after}</p> : <p className="hint">(문단을 뺐어요)</p>}</div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {truncated && <p className="err">결과가 길어 중간에 끊겼어요. 끝부분은 빼고 넣는 걸 권해요.</p>}
      {lost.length > 0 && <p className="err" role="alert">원래 글에 있던 {lost.length > 3 ? `${lost.slice(0, 3).join(", ")} 외 ${lost.length - 3}개` : lost.join(", ")}가 빠져요. 해당 곳은 원래대로 두는 게 안전해요.</p>}
      <div className="btn-row">
        <button type="button" className="btn solid" disabled={!tooLong && chosen.size === 0} onClick={() => onApply(merged)}>{tooLong ? "본문을 이 내용으로 바꾸기" : `고른 ${chosen.size}곳 본문에 넣기`}</button>
        {!tooLong && chosen.size < hunks.length && <button type="button" className="btn quiet" onClick={() => setChosen(new Set(hunks.map((_, k) => k)))}>모두 고르기</button>}
        <button type="button" className="btn quiet" onClick={onDiscard}>버리기</button>
      </div>
      <p className="hint">AI가 고친 글은 뜻이 달라질 수 있어요. 넣은 뒤에도 저장 전에 한 번 읽어 주세요.</p>
    </div>
  );
}

const LEVELS = [
  { id: "spell", label: "맞춤법만", ask: "맞춤법, 띄어쓰기, 오타, 어색한 조사만 고쳐 주세요. 문장 구조와 표현, 말투, 문단은 바꾸지 마세요." },
  { id: "read", label: "읽기 쉽게", ask: "글쓴이의 말투와 문단 구성은 살리면서, 길거나 꼬인 문장을 읽기 쉽게 다듬어 주세요. 고칠 필요가 없는 문단은 한 글자도 바꾸지 말고 그대로 두세요." },
  { id: "short", label: "간결하게", ask: "같은 뜻과 정보를 유지하면서 반복과 군더더기를 빼 더 짧고 간결하게 고쳐 주세요. 사실이나 수치는 빼지 마세요." },
] as const;
const KEEP = "제목(#), 코드 블록, 표, 사진 표시(![](photo:...)), 링크 주소는 그대로 두고, 문단은 빈 줄로 나눈 원래 순서를 지켜 주세요. 설명 없이 고친 본문(마크다운)만 돌려주세요.";
const MAX = 60000;

/* 관리 글쓰기의 "AI로 다듬기": 이미 쓴 본문을 정도(맞춤법만/읽기 쉽게/간결하게)와 요청에 맞춰 고치고, 바뀐 곳을 골라 넣는다 */
export function PolishPanel({ body, title, onApply }: { body: string; title: string; onApply: (md: string) => void }) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState<{ ok: boolean; name?: string } | null>(null);
  const [level, setLevel] = useState<(typeof LEVELS)[number]["id"]>("read");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ orig: string; text: string; truncated?: boolean } | null>(null);
  const [undo, setUndo] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const stop = useRef(false);
  useEffect(() => {
    if (!open || ready) return;
    fetch("/api/ai").then((r) => r.json()).then((j) => setReady({ ok: !!j.ready, name: j.name })).catch(() => setReady({ ok: false }));
  }, [open, ready]);
  useEffect(() => () => { stop.current = true; }, []);

  async function run() {
    setBusy(true); setErr(""); setRes(null); setUndo(null); stop.current = false;
    const orig = body;
    try {
      const ask = [LEVELS.find((l) => l.id === level)!.ask, KEEP, prompt.trim() && `글쓴이의 요청: ${prompt.trim()}`].filter(Boolean).join("\n");
      const r = await runAiJob({ action: "run", mode: "polish", prompt: ask, title, context: orig }, stop, 5 * 60_000);
      if (r) setRes({ orig, text: r.text.trim(), truncated: r.truncated });
    } catch (e) { setErr((e as Error).message || "AI 결과를 받지 못했어요."); }
    setBusy(false);
  }

  if (!open) return <button type="button" className="btn quiet pol-open" disabled={!body.trim()} title={body.trim() ? undefined : "본문을 먼저 써 주세요"} onClick={() => setOpen(true)}>AI로 다듬기</button>;
  const long = body.length > MAX;
  return (
    <section className="ai-panel pol-panel" aria-label="AI로 다듬기">
      <div className="ai-head">
        <b>AI로 다듬기</b>{ready?.name && <span className="hint">{ready.name}</span>}
        <button type="button" className="btn quiet" onClick={() => { stop.current = true; setBusy(false); setOpen(false); }}>닫기</button>
      </div>
      {ready && !ready.ok ? (
        <p className="hint">AI 연결이 없어요. <Link href="/me#ai">내 정보 &gt; AI 연결</Link>에서 API 키를 넣으면 쓸 수 있어요. 요금은 그 키의 계정으로 나가요.</p>
      ) : undo !== null ? (
        <div className="pol-done" role="status">
          <span>다듬은 내용을 본문에 넣었어요. 저장해야 사이트에 반영돼요.</span>
          <span className="btn-row">
            <button type="button" className="btn quiet" onClick={() => { onApply(undo); setUndo(null); }}>되돌리기</button>
            <button type="button" className="btn quiet" onClick={() => setUndo(null)}>한 번 더 다듬기</button>
          </span>
        </div>
      ) : res ? (
        <PolishReview orig={res.orig} next={res.text} truncated={res.truncated}
          onApply={(md) => { if (body !== res.orig && !confirm("다듬는 동안 본문이 바뀌었어요. 그 사이 고친 내용은 사라져요. 넣을까요?")) return; setUndo(body); onApply(md); setRes(null); }}
          onDiscard={() => setRes(null)} />
      ) : (
        <>
          <p className="hint">지금 본문 전체를 고쳐서, 바뀐 문단만 골라 넣을 수 있어요. 사진과 링크는 그대로 둬요.</p>
          <div className="seg" role="radiogroup" aria-label="다듬는 정도">
            {LEVELS.map((l) => <label key={l.id}><input type="radio" name="pollevel" checked={level === l.id} onChange={() => setLevel(l.id)} /><span>{l.label}</span></label>)}
          </div>
          <textarea className="ai-prompt" rows={2} maxLength={1000} value={prompt} placeholder="더 바라는 점이 있으면 적어 주세요. 예: 존댓말로 통일, 첫 문단을 더 짧게" onChange={(e) => setPrompt(e.target.value)} />
          {long && <p className="err">글이 너무 길어요({body.length.toLocaleString()}자). 6만 자 아래로 나눠서 다듬어 주세요.</p>}
          <div className="btn-row">
            <button type="button" className="btn solid" disabled={busy || ready === null || long || !body.trim()} onClick={run}>{busy ? "다듬는 중… (길면 1~2분)" : "다듬기"}</button>
            {busy && <button type="button" className="btn quiet" onClick={() => { stop.current = true; setBusy(false); }}>그만 기다리기</button>}
          </div>
          {err && <p className="err" role="alert">{err}</p>}
        </>
      )}
    </section>
  );
}
