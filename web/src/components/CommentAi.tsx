"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { runAiJob } from "@/lib/ai-client";
import type { CTarget } from "./Comments";

/* 댓글 AI: 글과 댓글을 읽고 댓글을 추천하거나(3개), 요청대로 댓글을 써 준다. 고른 댓글은 댓글 칸에 들어가고, 고쳐서 올린다.
   AI는 서버가 회원 자신의 키로 부른다(관리 > 게시판의 AI 설정을 따른다). */
type Ready = { ok: boolean; name?: string; provider?: string } | null;
let readyCache: Ready = null; // 한 화면에서 여러 댓글 칸이 연결 상태를 한 번만 묻는다

export function CommentAi({ target, parent, draft, onPick, onClose }: { target: CTarget; parent?: string; draft: string; onPick: (text: string) => void; onClose: () => void }) {
  const [ready, setReady] = useState<Ready>(readyCache);
  const [busy, setBusy] = useState<"suggest" | "write" | null>(null);
  const [picks, setPicks] = useState<string[]>([]);
  const [prompt, setPrompt] = useState("");
  const [err, setErr] = useState("");
  const stop = useRef(false);
  const clean = draft.replace(/^@\S+\s*/, "").trim(); // 답글 앞 @닉네임을 뺀 쓰던 댓글

  useEffect(() => {
    if (readyCache) return;
    fetch("/api/ai").then((r) => r.json()).then((j) => { readyCache = { ok: !!j.ready, name: j.name, provider: j.provider }; setReady(readyCache); }).catch(() => setReady({ ok: false }));
  }, []);
  useEffect(() => () => { stop.current = true; }, []);

  async function go(kind: "suggest" | "write") {
    setBusy(kind); setErr(""); setPicks([]); stop.current = false;
    try {
      const r = await runAiJob({ action: "comment", target, parent, kind, prompt, draft: clean }, stop);
      if (r) {
        const list = (kind === "suggest" ? r.text.split(/\n\s*={3,}\s*\n/) : [r.text]).map((x) => x.replace(/^\s*(\d+[.)]|[-*•])\s+/, "").trim()).filter(Boolean).slice(0, 3);
        if (!list.length) throw new Error("AI가 빈 결과를 돌려줬어요. 다시 해 주세요.");
        setPicks(list);
      }
    } catch (e) { setErr((e as Error).message); }
    setBusy(null);
  }

  return (
    <div className="cai" data-ai={ready?.provider ?? "none"} role="group" aria-label="댓글 AI">
      <div className="cai-head">
        <b>댓글 AI</b>{ready?.name && <span className="hint">{ready.name}</span>}
        <button type="button" className="btn quiet" onClick={() => { stop.current = true; onClose(); }}>닫기</button>
      </div>
      {ready && !ready.ok ? (
        <p className="hint">AI 연결이 없어요. <Link href="/me#ai">내 정보 &gt; AI 연결</Link>에서 내 API 키를 넣으면 쓸 수 있어요. 요금은 그 키의 계정으로 나가요.</p>
      ) : (
        <>
          <div className="cai-row">
            <button type="button" className="btn cai-go" disabled={!!busy || !ready} onClick={() => go("suggest")}>{busy === "suggest" ? "글과 댓글 읽는 중…" : picks.length && !busy ? "다른 추천 받기" : "추천 받기"}</button>
            <span className="hint">글과 달린 댓글을 읽고 세 가지를 골라 줘요.</span>
          </div>
          {/* 댓글 form 안에 들어가므로 form을 겹치지 않고 Enter를 직접 받는다 */}
          <div className="cai-row cai-write">
            <input type="text" value={prompt} maxLength={500} aria-label="AI에게 부탁할 내용" placeholder={clean ? "어떻게 고칠까요? (비우면 다듬기)" : "어떤 댓글을 쓸까요? 예: 장소 묻기"} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy && ready?.ok && (prompt.trim() || clean)) go("write"); } }} />
            <button type="button" className="btn" disabled={!!busy || !ready || (!prompt.trim() && !clean)} onClick={() => go("write")}>{busy === "write" ? "쓰는 중…" : "AI로 쓰기"}</button>
          </div>
          {busy && (
            <div className="cai-wait" role="status" aria-live="polite">
              {Array.from({ length: busy === "suggest" ? 3 : 1 }, (_, i) => <span key={i} className="cai-skel" style={{ animationDelay: `${i * 120}ms` }} />)}
              <span className="cai-wait-foot"><span className="hint">보통 5~15초 걸려요.</span><button type="button" className="btn quiet" onClick={() => { stop.current = true; setBusy(null); }}>그만 기다리기</button></span>
            </div>
          )}
          {err && <p className="err" role="alert">{err}</p>}
          {picks.length > 0 && !busy && (
            <ul className="cai-picks" aria-label="AI가 쓴 댓글">
              {picks.map((p, i) => <li key={i}><button type="button" onClick={() => onPick(p)}><span>{p}</span><em>댓글 칸에 넣기</em></button></li>)}
            </ul>
          )}
          <p className="hint cai-note">글과 댓글 내용이 내 AI 서비스로 보내져요. AI가 쓴 댓글은 내 말로 고쳐서 올려 주세요. 넣은 분량에 따라 &lsquo;AI 도움&rsquo;이나 &lsquo;AI 작성&rsquo; 표시가 붙어요.</p>
        </>
      )}
    </div>
  );
}
