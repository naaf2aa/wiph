"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { setStored, useStored } from "@/lib/useStored";
import type { RichHandle } from "../admin/RichEditor";

const RichEditor = dynamic(() => import("../admin/RichEditor").then((m) => m.RichEditor), { ssr: false, loading: () => <div className="rich rich-loading">편집기를 불러오는 중…</div> });

async function send(method: string, body: unknown) {
  const r = await fetch("/api/admin/notices", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." })) as Promise<{ ok?: boolean; error?: string }>;
}

/* 공지 화면의 운영진 도구: 고치기(제목·내용, WYSIWYG↔마크다운)와 내리기 */
export function NoticeTools({ sk, title: t0, body: b0, back, startEditing }: { sk: string; title: string; body: string; back: string; startEditing: boolean }) {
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
      <button type="button" className="btn quiet" onClick={() => setEditing(true)}>고치기</button>
      {confirmDel ? (
        <span className="inline-confirm" style={{ marginTop: 0 }}>
          <span>이 공지를 내릴까요? 되돌릴 수 없어요.</span>
          <button type="button" className="btn danger" disabled={busy} onClick={async () => { setBusy(true); const r = await send("DELETE", { sk }); setBusy(false); if (r.error) { setErr(r.error); return; } router.push(back); router.refresh(); }}>내리기</button>
          <button type="button" className="btn quiet" onClick={() => setConfirmDel(false)}>취소</button>
        </span>
      ) : <button type="button" className="btn quiet danger-text" onClick={() => setConfirmDel(true)}>내리기</button>}
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
  return (
    <form className="form-grid notice-edit" noValidate onSubmit={async (e) => {
      e.preventDefault(); setErr(""); setBusy(true);
      const r = await send("PATCH", { sk, title, body });
      setBusy(false);
      if (r.error) { setErr(r.error); return; }
      setEditing(false); router.replace(location.pathname); router.refresh();
    }}>
      <label className="field"><span>제목</span><input type="text" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="field"><span id="nbody">내용</span>
        <div className="editor-head">
          <div className="seg mode-seg" role="radiogroup" aria-label="편집 방식">
            <label><input type="radio" name="nmode" checked={mode === "rich"} onChange={() => setStored("editorMode", "rich")} /><span>WYSIWYG</span></label>
            <label><input type="radio" name="nmode" checked={mode === "md"} onChange={() => setStored("editorMode", "md")} /><span>마크다운</span></label>
          </div>
        </div>
        {mode === "rich" ? <RichEditor value={body} onChange={setBody} photos={{}} handle={rich} labelledBy="nbody" /> : <textarea rows={12} value={body} aria-labelledby="nbody" onChange={(e) => setBody(e.target.value)} />}
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        <button type="submit" className="btn solid" disabled={busy}>{busy ? "저장하는 중…" : "고친 내용 저장"}</button>
        <button type="button" className="btn quiet" onClick={() => { setEditing(false); setTitle(t0); setBody(b0); }}>취소</button>
      </div>
    </form>
  );
}
