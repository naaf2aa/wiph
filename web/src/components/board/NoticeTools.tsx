"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { setStored, useStored } from "@/lib/useStored";
import type { RichHandle } from "../admin/RichEditor";
import { useT } from "@/i18n/client";
import { EditorLoading } from "@/components/EditorLoading";

const RichEditor = dynamic(() => import("../admin/RichEditor").then((m) => m.RichEditor), { ssr: false, loading: () => <EditorLoading /> });

async function send(method: string, body: unknown, badResponse: string) {
  const r = await fetch("/api/admin/notices", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: badResponse })) as Promise<{ ok?: boolean; error?: string }>;
}

/* 공지 화면의 운영진 도구: 고치기(제목·내용, WYSIWYG↔마크다운)와 내리기 */
export function NoticeTools({ sk, title: t0, body: b0, back, startEditing }: { sk: string; title: string; body: string; back: string; startEditing: boolean }) {
  const t = useT("public");
  const router = useRouter();
  const [editing, setEditing] = useState(startEditing);
  const [confirmDel, setConfirmDel] = useState(false);
  const [title, setTitle] = useState(t0);
  const [body, setBody] = useState(b0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const rich = useRef<RichHandle | null>(null);
  const mode = useStored("editorMode", "rich") === "md" ? "md" : "rich";

  if (!editing) return (
    <div className="post-tools">
      <button type="button" className="btn quiet" onClick={() => setEditing(true)}>{t("noticeTools.edit")}</button>
      {confirmDel ? (
        <span className="inline-confirm" style={{ marginTop: 0 }}>
          <span>{t("noticeTools.takeDownThisNotice")}</span>
          <button type="button" className="btn danger" disabled={busy} onClick={async () => { setBusy(true); const r = await send("DELETE", { sk }, t("auth.badResponse")); setBusy(false); if (r.error) { setErr(r.error); return; } router.push(back); router.refresh(); }}>{t("noticeTools.takeDown")}</button>
          <button type="button" className="btn quiet" onClick={() => setConfirmDel(false)}>{t("common.cancel")}</button>
        </span>
      ) : <button type="button" className="btn quiet danger-text" onClick={() => setConfirmDel(true)}>{t("noticeTools.takeDown")}</button>}
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
  return (
    <form className="form-grid notice-edit" noValidate onSubmit={async (e) => {
      e.preventDefault(); setErr(""); setBusy(true);
      const r = await send("PATCH", { sk, title, body }, t("auth.badResponse"));
      setBusy(false);
      if (r.error) { setErr(r.error); return; }
      setEditing(false); router.replace(location.pathname); router.refresh();
    }}>
      <label className="field"><span>{t("boardForm.title")}</span><input type="text" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="field"><span id="nbody">{t("boardForm.content")}</span>
        <div className="editor-head">
          <div className="seg mode-seg" role="radiogroup" aria-label={t("boardForm.editingMode")}>
            <label><input type="radio" name="nmode" checked={mode === "rich"} onChange={() => setStored("editorMode", "rich")} /><span>WYSIWYG</span></label>
            <label><input type="radio" name="nmode" checked={mode === "md"} onChange={() => setStored("editorMode", "md")} /><span>{t("boardForm.markdown")}</span></label>
          </div>
        </div>
        {mode === "rich" ? <RichEditor value={body} onChange={setBody} photos={{}} handle={rich} labelledBy="nbody" /> : <textarea rows={12} value={body} aria-labelledby="nbody" onChange={(e) => setBody(e.target.value)} />}
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        <button type="submit" className="btn solid" disabled={busy}>{busy ? t("noticeTools.saving") : t("noticeTools.saveChanges")}</button>
        <button type="button" className="btn quiet" onClick={() => { setEditing(false); setTitle(t0); setBody(b0); }}>{t("common.cancel")}</button>
      </div>
    </form>
  );
}
