"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { runAiJob } from "@/lib/ai-client";
import { applyHunks, blocks, diffBlocks, lostTokens } from "@/lib/draft-diff";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

/* AI로 다듬기 결과 검토: 바뀐 문단마다 원래 / 다듬은 글을 나란히 보이고, 고른 곳만 본문에 넣는다.
   관리 글쓰기(블로그 글·페이지)와 게시판 글쓰기의 "다듬기"가 같이 쓴다. */
export function PolishReview({ orig, next, truncated, onApply, onDiscard }: { orig: string; next: string; truncated?: boolean; onApply: (md: string) => void; onDiscard: () => void }) {
  const t = useT("admin");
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
      <p className="hint">{t("polish.foundNothingToFix")}</p>
      <div className="btn-row"><button type="button" className="btn quiet" onClick={onDiscard}>{t("aiPanel.close")}</button></div>
    </div>
  );
  return (
    <div className="pol-review">
      <p className="pol-sum">{tooLong ? t("polish.theTextIsToo") : <>{rich(t("polish.changedToInsert"), { b: <b>{hunks.length}</b>, b2: <b>{chosen.size}</b> })}</>}</p>
      {!tooLong && (
        <ol className="pol-list">
          {hunks.map((h, k) => {
            const before = a.slice(h.oldStart, h.oldStart + h.oldLen).join("\n\n"), after = b.slice(h.newStart, h.newStart + h.newLen).join("\n\n");
            const on = chosen.has(k);
            return (
              <li key={k} className={on ? "on" : undefined}>
                <label className="pol-pick"><input type="checkbox" checked={on} onChange={() => toggle(k)} /><span>{on ? t("polish.polished") : t("polish.original")}</span></label>
                <div className="pol-pair">
                  <div className="pol-old"><span className="pol-tag">{t("polish.original2")}</span>{before ? <p>{before}</p> : <p className="hint">{t("polish.noneNewParagraph")}</p>}</div>
                  <div className="pol-new"><span className="pol-tag">{t("polish.polished2")}</span>{after ? <p>{after}</p> : <p className="hint">{t("polish.paragraphRemoved")}</p>}</div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {truncated && <p className="err">{t("polish.theResultWasLong")}</p>}
      {lost.length > 0 && <p className="err" role="alert">{t("polish.fromTheOriginal")} {lost.length > 3 ? t("polish.andMore", { v: lost.slice(0, 3).join(", "), v2: lost.length - 3 }) : lost.join(", ")}{t("polish.wouldBeDroppedIts")}</p>}
      <div className="btn-row">
        <button type="button" className="btn solid" disabled={!tooLong && chosen.size === 0} onClick={() => onApply(merged)}>{tooLong ? t("polish.replaceTheBodyWith") : t("polish.insertTheSelected", { n: chosen.size })}</button>
        {!tooLong && chosen.size < hunks.length && <button type="button" className="btn quiet" onClick={() => setChosen(new Set(hunks.map((_, k) => k)))}>{t("polish.selectAll")}</button>}
        <button type="button" className="btn quiet" onClick={onDiscard}>{t("polish.discard")}</button>
      </div>
      <p className="hint">{t("polish.aiEditsCanChange")}</p>
    </div>
  );
}

// i18n-ok-begin AI 프롬프트(ask, KEEP)는 모델에게만 보낸다. 결과 언어는 AI 함수가 사이트 언어로 맞춘다
const LEVELS = [
  { id: "spell", ask: "맞춤법, 띄어쓰기, 오타, 어색한 조사만 고쳐 주세요. 문장 구조와 표현, 말투, 문단은 바꾸지 마세요." },
  { id: "read", ask: "글쓴이의 말투와 문단 구성은 살리면서, 길거나 꼬인 문장을 읽기 쉽게 다듬어 주세요. 고칠 필요가 없는 문단은 한 글자도 바꾸지 말고 그대로 두세요." },
  { id: "short", ask: "같은 뜻과 정보를 유지하면서 반복과 군더더기를 빼 더 짧고 간결하게 고쳐 주세요. 사실이나 수치는 빼지 마세요." },
] as const;
const KEEP = "제목(#), 코드 블록, 표, 사진 표시(![](photo:...)), 링크 주소는 그대로 두고, 문단은 빈 줄로 나눈 원래 순서를 지켜 주세요. 설명 없이 고친 본문(마크다운)만 돌려주세요.";
// i18n-ok-end
const MAX = 60000;

/* 관리 글쓰기의 "AI로 다듬기": 이미 쓴 본문을 정도(맞춤법만/읽기 쉽게/간결하게)와 요청에 맞춰 고치고, 바뀐 곳을 골라 넣는다 */
export function PolishPanel({ body, title, onApply }: { body: string; title: string; onApply: (md: string) => void }) {
  const t = useT("admin");
  const tp = useT("public");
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
      const ask = [LEVELS.find((l) => l.id === level)!.ask, KEEP, prompt.trim() && `글쓴이의 요청: ${prompt.trim()}`].filter(Boolean).join("\n"); // i18n-ok
      const r = await runAiJob({ action: "run", mode: "polish", prompt: ask, title, context: orig }, stop, tp, 5 * 60_000);
      if (r) setRes({ orig, text: r.text.trim(), truncated: r.truncated });
    } catch (e) { setErr((e as Error).message || t("polish.couldntGetTheAi")); }
    setBusy(false);
  }

  if (!open) return <button type="button" className="btn quiet pol-open" disabled={!body.trim()} title={body.trim() ? undefined : t("polish.writeTheBodyFirst")} onClick={() => setOpen(true)}>{t("polish.polishWithAi")}</button>;
  const long = body.length > MAX;
  return (
    <section className="ai-panel pol-panel" aria-label={t("polish.polishWithAi")}>
      <div className="ai-head">
        <b>{t("polish.polishWithAi")}</b>{ready?.name && <span className="hint">{ready.name}</span>}
        <button type="button" className="btn quiet" onClick={() => { stop.current = true; setBusy(false); setOpen(false); }}>{t("aiPanel.close")}</button>
      </div>
      {ready && !ready.ok ? (
        <p className="hint">{rich(t("polish.noAiConnectionAdd"), { link: <Link href="/me#ai">{t("aiPanel.myAccountAiConnection")}</Link> })}</p>
      ) : undo !== null ? (
        <div className="pol-done" role="status">
          <span>{t("polish.insertedThePolishedText")}</span>
          <span className="btn-row">
            <button type="button" className="btn quiet" onClick={() => { onApply(undo); setUndo(null); }}>{t("backupAdmin.restore")}</button>
            <button type="button" className="btn quiet" onClick={() => setUndo(null)}>{t("polish.polishAgain")}</button>
          </span>
        </div>
      ) : res ? (
        <PolishReview orig={res.orig} next={res.text} truncated={res.truncated}
          onApply={(md) => { if (body !== res.orig && !confirm(t("polish.theBodyChangedWhile"))) return; setUndo(body); onApply(md); setRes(null); }}
          onDiscard={() => setRes(null)} />
      ) : (
        <>
          <p className="hint">{t("polish.fixesTheWholeBody")}</p>
          <div className="seg" role="radiogroup" aria-label={t("polish.polishLevel")}>
            {LEVELS.map((l) => <label key={l.id}><input type="radio" name="pollevel" checked={level === l.id} onChange={() => setLevel(l.id)} /><span>{t(`polish.level.${l.id}`)}</span></label>)}
          </div>
          <textarea className="ai-prompt" rows={2} maxLength={1000} value={prompt} placeholder={t("polish.addAnythingElseYoud")} onChange={(e) => setPrompt(e.target.value)} />
          {long && <p className="err">{t("polish.theTextIsToo2", { v: body.length.toLocaleString() })}</p>}
          <div className="btn-row">
            <button type="button" className="btn solid" disabled={busy || ready === null || long || !body.trim()} onClick={run}>{busy ? t("polish.polishingUpTo1") : t("aiPanel.mode.polish")}</button>
            {busy && <button type="button" className="btn quiet" onClick={() => { stop.current = true; setBusy(false); }}>{t("aiPanel.stopWaiting")}</button>}
          </div>
          {err && <p className="err" role="alert">{err}</p>}
        </>
      )}
    </section>
  );
}
