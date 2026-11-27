"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "../Icon";

const REASONS = ["스팸·광고", "욕설·비하", "개인정보 노출", "저작권 침해", "기타"];

/* 게시판 글: 고치기·지우기(쓴 사람·운영진), 신고(다른 사람), 추천 */
export function PostActions({ board, no, canEdit, canReport, loginHref }: { board: string; no: number; canEdit: boolean; canReport: boolean; loginHref: string | null }) {
  const router = useRouter();
  const [mode, setMode] = useState<"" | "del" | "report">("");
  const [reason, setReason] = useState(REASONS[0]);
  const [memo, setMemo] = useState("");
  const [msg, setMsg] = useState("");
  const call = async (url: string, method: string, body: unknown) => fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
  return (
    <>
      <div className="post-acts">
        {canEdit && <><Link href={`/board/${board}/${no}/edit`}>수정</Link><button type="button" onClick={() => setMode("del")}>삭제</button></>}
        {canReport && <button type="button" onClick={() => setMode("report")}>신고</button>}
        {!canEdit && !canReport && loginHref && <Link href={loginHref}>신고</Link>}
      </div>
      <div id="paSlot">
        {mode === "del" && (
          <div className="inline-confirm" role="group" aria-label="글 지우기 확인">
            <span>이 글을 지울까요? 지운 글의 번호({no}번)는 다시 쓰지 않아요.</span>
            <button type="button" className="btn danger" autoFocus onClick={async () => { const r = await call("/api/boards/posts", "DELETE", { board, no }); if (r.error) setMsg(r.error); else { router.push(r.url); router.refresh(); } }}>지우기</button>
            <button type="button" className="btn quiet" onClick={() => setMode("")}>취소</button>
          </div>
        )}
        {mode === "report" && (
          <form className="report" noValidate onSubmit={async (e) => { e.preventDefault(); const r = await call("/api/reports", "POST", { type: "bpost", target: { type: "bpost", board, no }, reason, memo }); setMsg(r.error ?? `'${reason}'(으)로 신고했어요. 운영진이 확인할게요.`); if (!r.error) setMode(""); }}>
            <b>글 신고</b>
            <div className="report-reasons" role="radiogroup" aria-label="신고 이유">{REASONS.map((r) => <label className="check" key={r}><input type="radio" name="prr" checked={reason === r} onChange={() => setReason(r)} />{r}</label>)}</div>
            <textarea rows={2} maxLength={300} placeholder="자세한 내용 (선택)" aria-label="자세한 내용" value={memo} onChange={(e) => setMemo(e.target.value)} />
            <div className="c-form-foot"><span className="hint">누가 신고했는지는 운영진에게만 보여요.</span><span className="btn-row"><button type="button" className="btn quiet" onClick={() => setMode("")}>취소</button><button type="submit" className="btn solid">신고하기</button></span></div>
          </form>
        )}
        {msg && <p className="hint" role="status">{msg}</p>}
      </div>
    </>
  );
}

export function LikeButton({ board, no, likes, liked, canLike, loginHref }: { board: string; no: number; likes: number; liked: boolean; canLike: boolean; loginHref: string | null }) {
  const [on, setOn] = useState(liked);
  const [n, setN] = useState(likes);
  const [err, setErr] = useState("");
  if (!canLike && loginHref) return <div className="likebox"><Link className="btn" href={loginHref}><Icon name="up" />추천 <span className="num">{n}</span></Link></div>;
  return (
    <div className="likebox" style={{ flexDirection: "column", alignItems: "center", gap: 8 }}>
      <button type="button" className="btn" aria-pressed={on} disabled={!canLike} onClick={async () => {
        const r = await fetch("/api/boards/like", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ board, no }) }).then((x) => x.json()).catch(() => ({ error: "추천하지 못했어요." }));
        if (r.error) { setErr(r.error); return; }
        setOn(r.liked); setN((x) => x + (r.liked ? 1 : -1));
      }}><Icon name="up" />추천 <span className="num">{n}</span></button>
      {err && <span className="hint">{err}</span>}
    </div>
  );
}
