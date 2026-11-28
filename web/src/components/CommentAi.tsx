"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { runAiJob } from "@/lib/ai-client";
import type { CTarget } from "./Comments";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

/* 댓글 AI: 글과 댓글을 읽고 댓글을 추천하거나(3개), 요청대로 댓글을 써 준다. 고른 댓글은 댓글 칸에 들어가고, 고쳐서 올린다.
   AI는 서버가 회원 자신의 키로 부른다(관리 > 게시판의 AI 설정을 따른다). */
type Ready = { ok: boolean; name?: string; provider?: string } | null;
let readyCache: Ready = null; // 한 화면에서 여러 댓글 칸이 연결 상태를 한 번만 묻는다

export function CommentAi({ target, parent, draft, onPick, onClose }: { target: CTarget; parent?: string; draft: string; onPick: (text: string) => void; onClose: () => void }) {
  const t = useT("public");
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
      const r = await runAiJob({ action: "comment", target, parent, kind, prompt, draft: clean }, stop, t);
      if (r) {
        const list = (kind === "suggest" ? r.text.split(/\n\s*={3,}\s*\n/) : [r.text]).map((x) => x.replace(/^\s*(\d+[.)]|[-*•])\s+/, "").trim()).filter(Boolean).slice(0, 3);
        if (!list.length) throw new Error(t("commentAi.theAiReturnedAn"));
        setPicks(list);
      }
    } catch (e) { setErr((e as Error).message); }
    setBusy(null);
  }

  return (
    <div className="cai" data-ai={ready?.provider ?? "none"} role="group" aria-label={t("commentAi.commentAi")}>
      <div className="cai-head">
        <b>{t("commentAi.commentAi")}</b>{ready?.name && <span className="hint">{ready.name}</span>}
        <button type="button" className="btn quiet" onClick={() => { stop.current = true; onClose(); }}>{t("common.close")}</button>
      </div>
      {ready && !ready.ok ? (
        <p className="hint">{rich(t("commentAi.noAiConnectionAdd"), { link: <Link href="/me#ai">{t("commentAi.myAccountAiConnection")}</Link> })}</p>
      ) : (
        <>
          <div className="cai-row">
            <button type="button" className="btn cai-go" disabled={!!busy || !ready} onClick={() => go("suggest")}>{busy === "suggest" ? t("commentAi.readingThePostAnd") : picks.length && !busy ? t("commentAi.suggestOthers") : t("commentAi.getSuggestions")}</button>
            <span className="hint">{t("commentAi.readsThePostAnd")}</span>
          </div>
          {/* 댓글 form 안에 들어가므로 form을 겹치지 않고 Enter를 직접 받는다 */}
          <div className="cai-row cai-write">
            <input type="text" value={prompt} maxLength={500} aria-label={t("commentAi.whatToAskThe")} placeholder={clean ? t("commentAi.howShouldItBe") : t("commentAi.whatCommentShouldIt")} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy && ready?.ok && (prompt.trim() || clean)) go("write"); } }} />
            <button type="button" className="btn" disabled={!!busy || !ready || (!prompt.trim() && !clean)} onClick={() => go("write")}>{busy === "write" ? t("commentAi.writing") : t("commentAi.writeWithAi")}</button>
          </div>
          {busy && (
            <div className="cai-wait" role="status" aria-live="polite">
              {Array.from({ length: busy === "suggest" ? 3 : 1 }, (_, i) => <span key={i} className="cai-skel" style={{ animationDelay: `${i * 120}ms` }} />)}
              <span className="cai-wait-foot"><span className="hint">{t("commentAi.usuallyTakes515")}</span><button type="button" className="btn quiet" onClick={() => { stop.current = true; setBusy(null); }}>{t("commentAi.stopWaiting")}</button></span>
            </div>
          )}
          {err && <p className="err" role="alert">{err}</p>}
          {picks.length > 0 && !busy && (
            <ul className="cai-picks" aria-label={t("commentAi.commentWrittenByAi")}>
              {picks.map((p, i) => <li key={i}><button type="button" onClick={() => onPick(p)}><span>{p}</span><em>{t("commentAi.insertIntoCommentBox")}</em></button></li>)}
            </ul>
          )}
          <p className="hint cai-note">{t("commentAi.thePostAndComments")}</p>
        </>
      )}
    </div>
  );
}
