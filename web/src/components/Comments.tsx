"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "./Icon";
import { AdminMark } from "@/skins/admin-mark";
import { MentionArea } from "./MentionArea";
import { CommentAi } from "./CommentAi";
import { aiShare, labelFor } from "@/lib/ai-client";

export type CommentItem = { sk: string; nick: string; gradeName: string | null; admin: boolean; at: string; text: string; edited?: boolean; mine: boolean; canDelete: boolean; parent?: string; deleted?: boolean; anchor: string; ai?: "help" | "write"; bot?: boolean };

/** 맨 위 댓글 다음에 그 답글들을 붙인 순서. 부모를 못 찾은 답글은 맨 위 댓글처럼 보인다. */
function thread(items: CommentItem[]): (CommentItem & { reply: boolean; last: boolean; top: string })[] {
  const tops = items.filter((c) => !c.parent || !items.some((x) => x.sk === c.parent));
  return tops.flatMap((t) => {
    const rs = items.filter((c) => c.parent === t.sk);
    const all = [{ ...t, reply: false, top: t.sk }, ...rs.map((r) => ({ ...r, reply: true, top: t.sk }))];
    return all.map((c, i) => ({ ...c, last: i === all.length - 1 }));
  });
}

/** @닉네임을 강조해서 그린다 */
function withMentions(text: string) {
  return text.split(/(@[가-힣a-zA-Z0-9_]{2,12})/g).map((part, i) => (i % 2 ? <span className="mention" key={i}>{part}</span> : part));
}
const REASONS = ["스팸·광고", "욕설·비하", "개인정보 노출", "저작권 침해", "기타"];
const AI_NAME = { help: "AI 도움", write: "AI 작성" } as const;
type AiLabel = keyof typeof AI_NAME;

/* 댓글 칸 하나의 AI 상태: 열림, 넣은 AI 글들(표시 계산용), 직접 고른 표시, 넣기 전 글(되돌리기) */
function useAiDraft() {
  const [open, setOpen] = useState(false);
  const [texts, setTexts] = useState<string[]>([]);
  const [pick, setPick] = useState<AiLabel | null>(null);
  const [undo, setUndo] = useState<string | null>(null);
  const reset = () => { setOpen(false); setTexts([]); setPick(null); setUndo(null); };
  return { open, setOpen, texts, setTexts, pick, setPick, undo, setUndo, reset };
}
type AiDraft = ReturnType<typeof useAiDraft>;
const labelOf = (d: AiDraft, text: string): AiLabel | null => d.pick ?? labelFor(aiShare(text, d.texts));

/** AI 글을 넣은 뒤 댓글 칸 아래에 나오는 줄: 붙을 표시(도움/작성)와 되돌리기 */
function AiMark({ d, text, setText, name }: { d: AiDraft; text: string; setText: (t: string) => void; name: string }) {
  const label = labelOf(d, text);
  if (!label && d.undo === null) return null;
  return (
    <div className="cai-mark">
      {label && <>
        <span className="hint">붙는 표시</span>
        <span className="seg" role="radiogroup" aria-label="AI 표시">
          {(["help", "write"] as const).map((k) => <label key={k}><input type="radio" name={name} checked={label === k} onChange={() => d.setPick(k)} /><span>{AI_NAME[k]}</span></label>)}
        </span>
      </>}
      {d.undo !== null && <button type="button" className="btn quiet" onClick={() => { setText(d.undo!); d.setUndo(null); }}>AI 넣기 전으로</button>}
    </div>
  );
}

async function call(method: string, url: string, body: unknown) {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." })) as Promise<{ ok?: boolean; error?: string }>;
}

/* 접힌 댓글. 로그인하면 쓰기, 내 댓글은 고치기·지우기, 남의 댓글은 신고(운영진은 지우기도). */
export type CTarget = { type: "post"; slug: string } | { type: "bpost"; board: string; no: number };

export function Comments({ target, items, me, loginHref, startOpen = false, otpOverdue = false, ai = false, blocked, qna }: { target: CTarget; items: CommentItem[]; me: string | null; loginHref: string; startOpen?: boolean; otpOverdue?: boolean; ai?: boolean; blocked?: string; qna?: { solved: string | null; canAccept: boolean; asker: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<{ sk: string; kind: "edit" | "del" | "report" } | null>(null);
  const [editText, setEditText] = useState("");
  const [reason, setReason] = useState(REASONS[0]);
  const [memo, setMemo] = useState("");
  const [replyTo, setReplyTo] = useState<{ top: string; sk: string } | null>(null);
  const [replyText, setReplyText] = useState("");
  const canWrite = !!me && !otpOverdue && !blocked; // blocked: 권한 탭에서 이 등급의 댓글을 막은 경우의 안내
  const mainAi = useAiDraft(), replyAi = useAiDraft();
  /** AI 글 넣기: 답글 앞의 @닉네임은 남긴다 */
  const putAi = (d: AiDraft, cur: string, set: (t: string) => void) => (t: string) => {
    const at = cur.match(/^@\S+\s+/)?.[0] ?? "";
    d.setUndo(cur); set(at + t); d.setTexts([...d.texts, t]);
  };
  const aiBtn = (d: AiDraft) => ai && <button type="button" className="btn quiet cai-open" aria-expanded={d.open} onClick={() => d.setOpen(!d.open)}>AI 도움받기</button>;

  const run = async (method: string, url: string, body: unknown, done: string) => {
    setBusy(true); setMsg(null);
    const r = await call(method, url, body);
    setBusy(false);
    if (r.error) { setMsg(r.error); return false; }
    setMsg(done); setMode(null); router.refresh(); return true;
  };

  return (
    <section className="comments" aria-label="댓글">
      <button type="button" className="c-toggle" aria-expanded={open} aria-controls="cbody" onClick={() => setOpen(!open)}>
        <Icon name="right" />댓글 {items.filter((x) => !x.deleted).length}개
      </button>
      <div className="c-body" id="cbody" hidden={!open}>
        {qna?.solved && (() => { const s = items.find((x) => x.sk === qna.solved && !x.deleted); return s ? <a className="c-solved-box" href={`#${s.anchor}`}><span className="solved-flag">채택된 답</span><b>{s.nick}</b><span>{s.text.length > 80 ? `${s.text.slice(0, 80)}…` : s.text}</span></a> : null; })()}
        {thread(items).map((c) => (
          <div key={c.sk} className="c-thread-part">
          <div className={`c-item${c.reply ? " reply" : ""}${qna?.solved === c.sk ? " solved" : ""}`} id={c.anchor}>
            <div className="c-av">{c.deleted ? "" : (c.admin && <AdminMark id={`cav-${c.sk.slice(-8)}`} />) || c.nick[0]}</div>
            <div className="c-main">
              {c.deleted ? <p className="c-gone">삭제된 댓글이에요.</p> : <>
              <header>
                <b>{c.nick}</b>
                {c.bot ? <span className="bot-badge" title="관리자가 만든 AI 회원이 쓴 댓글이에요">AI 회원</span> : c.gradeName && c.gradeName !== "정회원" && <span className={`grade${c.admin ? " admin" : ""}`}>{c.gradeName}</span>}
                <span className="num">{c.at}{c.edited ? " · 고침" : ""}</span>
                {c.ai && <span className={`ai-badge${c.ai === "write" ? " write" : ""}`}>{AI_NAME[c.ai]}</span>}
                {qna?.solved === c.sk && <span className="solved-flag">채택된 답</span>}
                {me && (
                  <span className="c-acts">
                    {canWrite && <button type="button" onClick={() => { setReplyTo({ top: c.top, sk: c.sk }); setReplyText(c.mine ? "" : `@${c.nick} `); replyAi.reset(); }}>답글</button>}
                    {c.mine && <button type="button" onClick={() => { setMode({ sk: c.sk, kind: "edit" }); setEditText(c.text); }}>수정</button>}
                    {c.canDelete && <button type="button" onClick={() => setMode({ sk: c.sk, kind: "del" })}>삭제</button>}
                    {!c.mine && !c.bot && c.gradeName !== null && <Link href={`/messages/${encodeURIComponent(c.nick)}`}>쪽지</Link>}
                    {!c.mine && <button type="button" onClick={() => { setMode({ sk: c.sk, kind: "report" }); setReason(REASONS[0]); setMemo(""); }}>신고</button>}
                    {qna?.canAccept && target.type === "bpost" && !c.bot && c.nick !== qna.asker && (qna.solved === c.sk
                      ? <button type="button" disabled={busy} onClick={() => run("POST", "/api/boards/solve", { board: target.board, no: target.no, sk: null }, "채택을 취소했어요.")}>채택 취소</button>
                      : <button type="button" className="c-accept" disabled={busy} onClick={() => run("POST", "/api/boards/solve", { board: target.board, no: target.no, sk: c.sk }, "이 답을 채택했어요. 목록에 '해결됨'이 붙어요.")}>채택</button>)}
                  </span>
                )}
              </header>
              {mode?.sk === c.sk && mode.kind === "edit" ? (
                <div className="inline-edit">
                  <MentionArea rows={3} maxLength={1000} aria-label="댓글 고치기" value={editText} onValue={setEditText} autoFocus />
                  <div className="c-form-foot"><span /><span className="btn-row">
                    <button type="button" className="btn quiet" onClick={() => setMode(null)}>취소</button>
                    <button type="button" className="btn solid" disabled={busy} onClick={() => run("PATCH", "/api/comments", { target, sk: c.sk, text: editText }, "댓글을 고쳤어요.")}>저장</button>
                  </span></div>
                </div>
              ) : <p>{withMentions(c.text)}</p>}
              {mode?.sk === c.sk && mode.kind === "del" && (
                <div className="inline-confirm" role="group" aria-label="댓글 지우기 확인">
                  <span>이 댓글을 지울까요?</span>
                  <button type="button" className="btn danger" disabled={busy} autoFocus onClick={() => run("DELETE", "/api/comments", { target, sk: c.sk }, "댓글을 지웠어요.")}>지우기</button>
                  <button type="button" className="btn quiet" onClick={() => setMode(null)}>취소</button>
                </div>
              )}
              {mode?.sk === c.sk && mode.kind === "report" && (
                <form className="report" noValidate onSubmit={(e) => { e.preventDefault(); run("POST", "/api/reports", { type: "comment", target, sk: c.sk, reason, memo }, `'${reason}'(으)로 신고했어요. 운영진이 확인할게요.`); }}>
                  <b>댓글 신고</b>
                  <div className="report-reasons" role="radiogroup" aria-label="신고 이유">
                    {REASONS.map((r) => <label className="check" key={r}><input type="radio" name={`rr-${c.sk}`} checked={reason === r} onChange={() => setReason(r)} />{r}</label>)}
                  </div>
                  <textarea rows={2} maxLength={300} placeholder="자세한 내용 (선택)" aria-label="자세한 내용" value={memo} onChange={(e) => setMemo(e.target.value)} />
                  <div className="c-form-foot"><span className="hint">누가 신고했는지는 운영진에게만 보여요.</span><span className="btn-row">
                    <button type="button" className="btn quiet" onClick={() => setMode(null)}>취소</button>
                    <button type="submit" className="btn solid" disabled={busy}>신고하기</button>
                  </span></div>
                </form>
              )}
              </>}
            </div>
          </div>
          {c.last && replyTo?.top === c.top && canWrite && (
            <form className="c-form reply-form" noValidate onSubmit={async (e) => {
              e.preventDefault();
              if (!replyText.trim()) { setMsg("답글 내용을 써 주세요."); return; }
              if (await run("POST", "/api/comments", { target, text: replyText, parent: replyTo.sk, ai: labelOf(replyAi, replyText) }, "답글을 달았어요.")) { setReplyText(""); setReplyTo(null); replyAi.reset(); }
            }}>
              {ai && <div className="c-form-head"><span className="hint">답글 쓰기</span>{aiBtn(replyAi)}</div>}
              {replyAi.open && <CommentAi target={target} parent={replyTo.sk} draft={replyText} onPick={putAi(replyAi, replyText, setReplyText)} onClose={() => replyAi.setOpen(false)} />}
              <MentionArea rows={2} maxLength={1000} aria-label="답글 쓰기" placeholder="답글을 남겨 주세요. @닉네임으로 다른 회원을 부를 수 있어요." value={replyText} onValue={setReplyText} autoFocus />
              <AiMark d={replyAi} text={replyText} setText={setReplyText} name={`rai-${c.top}`} />
              <div className="c-form-foot"><span className="hint">{replyText.length}/1000</span><span className="btn-row">
                <button type="button" className="btn quiet" onClick={() => setReplyTo(null)}>취소</button>
                <button type="submit" className="btn solid" disabled={busy}>{busy ? "올리는 중…" : "답글 달기"}</button>
              </span></div>
            </form>
          )}
          </div>
        ))}
        {!items.length && <p className="hint" style={{ margin: 0 }}>아직 댓글이 없어요. 첫 댓글을 남겨 주세요.</p>}
        {msg && <p className="hint" role="status" style={{ margin: 0 }}>{msg}</p>}
        {me && blocked ? (
          <div className="c-login"><span>{blocked}</span></div>
        ) : me && otpOverdue ? (
          <div className="c-login"><span>OTP 설정 기한이 지나 댓글을 쓸 수 없어요. OTP를 설정하면 바로 다시 쓸 수 있어요.</span><Link className="btn" href="/otp/setup?next=/me">OTP 설정하기</Link></div>
        ) : me ? (
          <form className="c-form" noValidate onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim()) { setMsg("댓글 내용을 써 주세요."); return; }
            if (await run("POST", "/api/comments", { target, text, ai: labelOf(mainAi, text) }, "댓글을 달았어요.")) { setText(""); mainAi.reset(); }
          }}>
            <div className="c-form-head"><label className="field" htmlFor="cText"><span>댓글 쓰기</span></label>{aiBtn(mainAi)}</div>
            {mainAi.open && <CommentAi target={target} draft={text} onPick={putAi(mainAi, text, setText)} onClose={() => mainAi.setOpen(false)} />}
            <MentionArea id="cText" rows={3} maxLength={1000} placeholder={`${me} 님, 댓글을 남겨 주세요. @닉네임으로 다른 회원을 부를 수 있어요.`} value={text} onValue={setText} />
            <AiMark d={mainAi} text={text} setText={setText} name="mai" />
            <div className="c-form-foot"><span className="hint">{text.length}/1000</span></div>
            <button type="submit" className="btn solid c-submit" disabled={busy}>{busy ? "올리는 중…" : "댓글 달기"}</button>
          </form>
        ) : (
          <div className="c-login"><span>댓글은 로그인한 뒤에 쓸 수 있어요.</span><Link className="btn" href={loginHref}>로그인</Link></div>
        )}
      </div>
    </section>
  );
}
