"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PolishReview } from "./Polish";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

/* 글쓰기 화면의 "AI로 쓰기". 초안 / 이어 쓰기 / 다듬기. 결과를 먼저 보여 주고, 확인하면 본문에 넣는다.
   생성은 서버의 별도 작업(AI Lambda)이 하고, 여기서는 2초마다 결과를 확인한다(최대 5분). */
type Mode = "draft" | "continue" | "polish";
const MODES: Mode[] = ["draft", "continue", "polish"];

export function AiPanel({ board, body, title, onInsert, onReplace }: { board?: string; body: string; title: string; onInsert: (md: string) => void; onReplace: (md: string) => void }) {
  const t = useT("admin");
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
      if (!stop.current && Date.now() >= until) throw new Error(t("aiPanel.itsTakingTooLong"));
    } catch (e) { setErr((e as Error).message || t("aiPanel.couldntGetTheAi")); }
    setBusy(false);
  }

  if (!open) return <button type="button" className="btn quiet ai-open" onClick={() => setOpen(true)}>{t("aiPanel.writeWithAi")}</button>;
  return (
    <section className="ai-panel" aria-label={t("aiPanel.writeWithAi")}>
      <div className="ai-head">
        <b>{t("aiPanel.writeWithAi")}</b>{ready?.name && <span className="hint">{ready.name}</span>}
        <button type="button" className="btn quiet" onClick={() => { stop.current = true; setOpen(false); }}>{t("aiPanel.close")}</button>
      </div>
      {ready && !ready.ok ? (
        <p className="hint">{rich(t("aiPanel.noAiConnectionAdd"), { link: <Link href="/me#ai">{t("aiPanel.myAccountAiConnection")}</Link> })}</p>
      ) : (
        <>
          <div className="seg" role="radiogroup" aria-label={t("aiPanel.aiTask")}>
            {MODES.map((m) => <label key={m}><input type="radio" name="aimode" checked={mode === m} onChange={() => { setMode(m); setResult(null); }} /><span>{t(`aiPanel.mode.${m}`)}</span></label>)}
          </div>
          <textarea className="ai-prompt" rows={3} maxLength={4000} value={prompt} placeholder={t(`aiPanel.hint.${mode}`)} onChange={(e) => setPrompt(e.target.value)} />
          <div className="btn-row">
            <button type="button" className="btn solid" disabled={busy || ready === null} onClick={run}>{busy ? t("aiPanel.writingUpTo1") : t("aiPanel.create")}</button>
            {busy && <button type="button" className="btn quiet" onClick={() => { stop.current = true; setBusy(false); }}>{t("aiPanel.stopWaiting")}</button>}
          </div>
          {err && <p className="err" role="alert">{err}</p>}
          {result && mode === "polish" && (
            <PolishReview orig={result.orig} next={result.text.trim()} truncated={result.truncated} onApply={(md) => { onReplace(md); setResult(null); }} onDiscard={() => setResult(null)} />
          )}
          {result && mode !== "polish" && (
            <div className="ai-result">
              <pre>{result.text}</pre>
              {result.truncated && <p className="hint">{t("aiPanel.theResultWasLong")}</p>}
              <div className="btn-row">
                <button type="button" className="btn solid" onClick={() => { onInsert(result.text); setResult(null); }}>{t("aiPanel.insertIntoBody")}</button>
                <button type="button" className="btn quiet" onClick={run} disabled={busy}>{t("aiPanel.createAgain")}</button>
              </div>
              <p className="hint">{t("aiPanel.aiTextCanBe")}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
