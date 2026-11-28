"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "../Icon";
import { useT } from "@/i18n/client";

const REASONS = ["spam", "abuse", "privacy", "copyright", "etc"] as const; // lib/comments REPORT_REASONS와 같게

/* 게시판 글: 고치기·지우기(쓴 사람·운영진), 신고(다른 사람), 추천 */
export function PostActions({ board, no, canEdit, canReport, loginHref }: { board: string; no: number; canEdit: boolean; canReport: boolean; loginHref: string | null }) {
  const t = useT("public");
  const router = useRouter();
  const [mode, setMode] = useState<"" | "del" | "report">("");
  const [reason, setReason] = useState<(typeof REASONS)[number]>(REASONS[0]);
  const [memo, setMemo] = useState("");
  const [msg, setMsg] = useState("");
  const call = async (url: string, method: string, body: unknown) => fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ error: t("follow.couldntReadTheServer") }));
  return (
    <>
      <div className="post-acts">
        {canEdit && <><Link href={`/board/${board}/${no}/edit`}>{t("comments.edit")}</Link><button type="button" onClick={() => setMode("del")}>{t("comments.delete")}</button></>}
        {canReport && <button type="button" onClick={() => setMode("report")}>{t("comments.report")}</button>}
        {!canEdit && !canReport && loginHref && <Link href={loginHref}>{t("comments.report")}</Link>}
      </div>
      <div id="paSlot">
        {mode === "del" && (
          <div className="inline-confirm" role="group" aria-label={t("postActions.confirmPostDeletion")}>
            <span>{t("postActions.deleteThisPostIts", { no })}</span>
            <button type="button" className="btn danger" autoFocus onClick={async () => { const r = await call("/api/boards/posts", "DELETE", { board, no }); if (r.error) setMsg(r.error); else { router.push(r.url); router.refresh(); } }}>{t("passkey.remove")}</button>
            <button type="button" className="btn quiet" onClick={() => setMode("")}>{t("common.cancel")}</button>
          </div>
        )}
        {mode === "report" && (
          <form className="report" noValidate onSubmit={async (e) => { e.preventDefault(); const r = await call("/api/reports", "POST", { type: "bpost", target: { type: "bpost", board, no }, reason, memo }); setMsg(r.error ?? t("comments.reportedAsModeratorsWill", { reason: t(`report.reason.${reason}`) })); if (!r.error) setMode(""); }}>
            <b>{t("postActions.reportPost")}</b>
            <div className="report-reasons" role="radiogroup" aria-label={t("comments.reason")}>{REASONS.map((r) => <label className="check" key={r}><input type="radio" name="prr" checked={reason === r} onChange={() => setReason(r)} />{t(`report.reason.${r}`)}</label>)}</div>
            <textarea rows={2} maxLength={300} placeholder={t("comments.detailsOptional")} aria-label={t("comments.details")} value={memo} onChange={(e) => setMemo(e.target.value)} />
            <div className="c-form-foot"><span className="hint">{t("comments.onlyModeratorsCanSee")}</span><span className="btn-row"><button type="button" className="btn quiet" onClick={() => setMode("")}>{t("common.cancel")}</button><button type="submit" className="btn solid">{t("comments.report2")}</button></span></div>
          </form>
        )}
        {msg && <p className="hint" role="status">{msg}</p>}
      </div>
    </>
  );
}

export function LikeButton({ board, no, likes, liked, canLike, loginHref }: { board: string; no: number; likes: number; liked: boolean; canLike: boolean; loginHref: string | null }) {
  const t = useT("public");
  const [on, setOn] = useState(liked);
  const [n, setN] = useState(likes);
  const [err, setErr] = useState("");
  if (!canLike && loginHref) return <div className="likebox"><Link className="btn" href={loginHref}><Icon name="up" />{t("boardList.likes2")} <span className="num">{n}</span></Link></div>;
  return (
    <div className="likebox" style={{ flexDirection: "column", alignItems: "center", gap: 8 }}>
      <button type="button" className="btn" aria-pressed={on} disabled={!canLike} onClick={async () => {
        const r = await fetch("/api/boards/like", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ board, no }) }).then((x) => x.json()).catch(() => ({ error: t("postActions.couldntLikeThePost") }));
        if (r.error) { setErr(r.error); return; }
        setOn(r.liked); setN((x) => x + (r.liked ? 1 : -1));
      }}><Icon name="up" />{t("boardList.likes2")} <span className="num">{n}</span></button>
      {err && <span className="hint">{err}</span>}
    </div>
  );
}
