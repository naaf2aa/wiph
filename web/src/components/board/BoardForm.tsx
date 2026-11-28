"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { setStored, useStored } from "@/lib/useStored";
import { MediaPanel, type EFile, type EPhoto } from "../admin/MediaPanel";
import { AiPanel } from "../admin/AiPanel";
import type { RichHandle } from "../admin/RichEditor";
import { useZone, useT } from "@/i18n/client";
import { fromLocalInput } from "@/lib/zone";
import { EditorLoading } from "@/components/EditorLoading";

const RichEditor = dynamic(() => import("../admin/RichEditor").then((m) => m.RichEditor), { ssr: false, loading: () => <EditorLoading /> });

export type BoardFormInit = {
  board: string; boardName: string; no?: number; title: string; body: string; secret: boolean; ai?: "help" | "write"; allowAi?: boolean;
  allowSecret: boolean; allowFiles: boolean; timed: boolean; needPhoto?: boolean; photos?: Record<string, EPhoto>; files?: EFile[];
  minPub: string; defaultPub: string; defaultExp: string; // datetime-local 값(서버에서 계산)
};

/* 게시판 글쓰기·고치기. 공개 예정·사라지는 시각은 새 글에서만 정하고, 정한 글은 제목을 바꿀 수 없다. */
export function BoardForm({ init, blockedMsg }: { init: BoardFormInit; blockedMsg?: string }) {
  const t = useT("public");
  const z = useZone();
  const router = useRouter();
  const isNew = !init.no;
  const [title, setTitle] = useState(init.title);
  const [body, setBody] = useState(init.body);
  const [secret, setSecret] = useState(init.secret);
  const [pub, setPub] = useState<"now" | "later">("now");
  const [pubAt, setPubAt] = useState(init.defaultPub);
  const [exp, setExp] = useState<"none" | "set">("none");
  const [expAt, setExpAt] = useState(init.defaultExp);
  const [photos, setPhotos] = useState<Record<string, EPhoto>>(init.photos ?? {});
  const [files, setFiles] = useState<EFile[]>(init.files ?? []);
  // AI 표시: 넣은 AI 결과 글자 수로 정한다(절반 이상이면 AI 작성). 쓴 사람이 바꿀 수 있지만, AI를 썼으면 표시를 뺄 수는 없다
  const [aiChars, setAiChars] = useState(0);
  const [aiPick, setAiPick] = useState<"help" | "write" | null>(init.ai ?? null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // 투표(새 글에만): 고를 것 2~6개, 여러 개 고르기, 기간
  const [poll, setPoll] = useState<{ on: boolean; options: string[]; multi: boolean; end: boolean; endsAt: string }>({ on: false, options: ["", ""], multi: false, end: false, endsAt: init.defaultExp });
  const ta = useRef<HTMLTextAreaElement>(null);
  const rich = useRef<RichHandle | null>(null);
  const editMode = useStored("editorMode", "rich") === "md" ? "md" : "rich";
  const [richKey, setRichKey] = useState(0);
  const insert = (line: string) => editMode === "rich" && rich.current ? rich.current.insertMarkdown(line) : setBody((b) => { const at = ta.current ? ta.current.selectionStart : b.length; const before = b.slice(0, at).replace(/\s*$/, ""), after = b.slice(at).replace(/^\s*/, ""); return `${before}${before ? "\n\n" : ""}${line}\n\n${after}`; });
  const removeFromBody = (id: string) => { setBody((b) => b.replace(new RegExp(`\\n*!\\[\\]\\(photo:${id}\\)\\n*`, "g"), "\n\n").trim()); setRichKey((k) => k + 1); };
  const titleLocked = !isNew && init.timed;
  const willLock = isNew && (pub === "later" || exp === "set");

  const aiAuto: "help" | "write" | null = aiChars > 0 ? (aiChars >= body.trim().length * 0.5 ? "write" : "help") : null;
  const aiLabel = aiPick ?? aiAuto;
  const submit = async () => {
    setErr("");
    if (!title.trim()) { setErr(t("boardForm.pleaseWriteATitle")); return; }
    if (!body.trim()) { setErr(t("boardForm.pleaseWriteTheContent")); return; }
    setBusy(true);
    if (isNew && poll.on && poll.options.filter((o) => o.trim()).length < 2) { setErr(t("boardForm.addAtLeastTwo")); return; }
    const payload = { board: init.board, no: init.no, title, body, secret, photos, files, ai: aiLabel, ...(isNew && poll.on ? { poll: { options: poll.options, multi: poll.multi, ...(poll.end ? { endsAt: fromLocalInput(z, poll.endsAt) } : {}) } } : {}),
      ...(isNew ? { publishAt: pub === "later" ? fromLocalInput(z, pubAt) : null, expireAt: exp === "set" ? fromLocalInput(z, expAt) : null } : {}) };
    const r = await fetch("/api/boards/posts", { method: isNew ? "POST" : "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }).then((x) => x.json()).catch(() => ({ error: t("follow.couldntReadTheServer") }));
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    router.push(r.url); router.refresh();
  };

  return (
    <form className="form-grid" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {blockedMsg && <div className="banner warn"><span>{blockedMsg}</span></div>}
      <label className="field"><span>{t("boardForm.title")}</span>
        <input type="text" value={title} maxLength={80} readOnly={titleLocked} onChange={(e) => setTitle(e.target.value)} autoFocus={isNew} />
        {titleLocked && <small className="hint">{t("boardForm.youCantChangeThe")}</small>}
      </label>
      <div className="field"><span id="bbodyLabel">{t("boardForm.content")}</span>
        <div className="editor-head">
          <div className="seg mode-seg" role="radiogroup" aria-label={t("boardForm.editingMode")}>
            <label><input type="radio" name="bmode" checked={editMode === "rich"} onChange={() => { setStored("editorMode", "rich"); setRichKey((k) => k + 1); }} /><span>WYSIWYG</span></label>
            <label><input type="radio" name="bmode" checked={editMode === "md"} onChange={() => setStored("editorMode", "md")} /><span>{t("boardForm.markdown")}</span></label>
          </div>
        </div>
        {/* 내 API 키를 넣은 회원만 쓸 수 있다(요금은 각자) */}
        {init.allowAi && <AiPanel board={init.board} body={body} title={title} onInsert={(md) => { setAiChars((n) => n + md.length); insert(md); }} onReplace={(md) => { setAiChars(md.length); setBody(md); setRichKey((k) => k + 1); }} />}
        {editMode === "rich"
          ? <RichEditor key={richKey} value={body} onChange={setBody} photos={photos} handle={rich} labelledBy="bbodyLabel" />
          : <textarea ref={ta} rows={12} value={body} maxLength={20000} aria-labelledby="bbodyLabel" onChange={(e) => setBody(e.target.value)} />}
        <small className="hint">{editMode === "rich" ? t("boardForm.writeAsItWill") : t("boardForm.writeInMarkdown")} {t("boardForm.upTo20000")}</small>
      </div>
      {init.needPhoto && <p className="hint need-photo">{t("boardForm.thisIsAPhoto")}</p>}
      {init.allowFiles && <MediaPanel board={init.board} limitNote={t("boardForm.upTo20mbPer")} photos={photos} setPhotos={setPhotos} cover={undefined} setCover={() => {}} files={files} setFiles={setFiles} insert={insert} removeFromBody={removeFromBody} />}
      <div className="opts">
        {aiLabel && (
          <div className="field ai-label-field">
            <span>{t("comments.aiLabel")}</span>
            <div className="seg" role="radiogroup" aria-label={t("comments.aiLabel")}>
              <label><input type="radio" name="bai" checked={aiLabel === "help"} onChange={() => setAiPick("help")} /><span>{t("aiBadge.help")}</span></label>
              <label><input type="radio" name="bai" checked={aiLabel === "write"} onChange={() => setAiPick("write")} /><span>{t("aiBadge.write")}</span></label>
            </div>
            <small className="hint">{t("boardForm.contentWrittenWithAi")}{aiAuto && !aiPick ? ` ${t("boardForm.aiAutoPicked", { label: t(`aiBadge.${aiAuto}`) })}` : ""}</small>
          </div>
        )}
        {init.allowSecret && <label className="check"><input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />{t("boardForm.privatePostOnlyYou")}</label>}
        {isNew && (
          <>
            <div className="field"><span>{t("boardForm.publishTime")}</span>
              <div className="seg" role="radiogroup" aria-label={t("boardForm.publishTime")}>
                <label><input type="radio" name="pub" checked={pub === "now"} onChange={() => setPub("now")} /><span>{t("boardForm.publishNow")}</span></label>
                <label><input type="radio" name="pub" checked={pub === "later"} onChange={() => setPub("later")} /><span>{t("boardForm.schedule")}</span></label>
              </div>
              {pub === "later" && <input type="datetime-local" value={pubAt} min={init.minPub} onChange={(e) => setPubAt(e.target.value)} aria-label={t("boardForm.publishDateAndTime")} style={{ maxWidth: 260 }} />}
            </div>
            <div className="field"><span>{t("boardForm.disappearTime")}</span>
              <div className="seg" role="radiogroup" aria-label={t("boardForm.disappearTime")}>
                <label><input type="radio" name="exp" checked={exp === "none"} onChange={() => setExp("none")} /><span>{t("boardForm.doesntDisappear")}</span></label>
                <label><input type="radio" name="exp" checked={exp === "set"} onChange={() => setExp("set")} /><span>{t("boardForm.setATime")}</span></label>
              </div>
              {exp === "set" && <>
                <input type="datetime-local" value={expAt} onChange={(e) => setExpAt(e.target.value)} aria-label={t("boardForm.disappearDateAndTime")} style={{ maxWidth: 260 }} />
                <small className="hint">{t("boardForm.itMustStayVisible")}</small>
              </>}
            </div>
            {willLock && <p className="hint" style={{ margin: 0 }}>{t("boardForm.youCantChangeThe2")}</p>}
          </>
        )}
      </div>
      {isNew && (
        <div className="field poll-edit"><span>{t("boardForm.poll")}</span>
          <label className="check"><input type="checkbox" checked={poll.on} onChange={(e) => setPoll({ ...poll, on: e.target.checked })} />{t("boardForm.addAPollTo")}</label>
          {poll.on && <>
            {poll.options.map((o, i) => (
              <div key={i} className="poll-edit-row">
                <input type="text" value={o} maxLength={60} placeholder={t("boardForm.option", { v: i + 1 })} aria-label={t("boardForm.option", { v: i + 1 })} onChange={(e) => setPoll({ ...poll, options: poll.options.map((x, j) => (j === i ? e.target.value : x)) })} />
                {poll.options.length > 2 && <button type="button" className="btn quiet" aria-label={t("boardForm.removeOption", { v: i + 1 })} onClick={() => setPoll({ ...poll, options: poll.options.filter((_, j) => j !== i) })}>{t("boardForm.remove")}</button>}
              </div>
            ))}
            {poll.options.length < 6 && <button type="button" className="btn quiet poll-add" onClick={() => setPoll({ ...poll, options: [...poll.options, ""] })}>{t("boardForm.addOption")}</button>}
            <div className="poll-edit-row">
              <label className="check"><input type="checkbox" checked={poll.multi} onChange={(e) => setPoll({ ...poll, multi: e.target.checked })} />{t("boardForm.allowMultipleChoices")}</label>
            </div>
            <div className="poll-edit-row">
              <label className="check"><input type="checkbox" checked={poll.end} onChange={(e) => setPoll({ ...poll, end: e.target.checked })} />{t("boardForm.setAClosingTime")}</label>
              {poll.end && <input type="datetime-local" value={poll.endsAt} min={init.minPub} aria-label={t("boardForm.pollClosingDateAnd")} onChange={(e) => setPoll({ ...poll, endsAt: e.target.value })} style={{ maxWidth: 260 }} />}
              {!poll.end && <span className="hint">{t("boardForm.staysOpenWithNo")}</span>}
            </div>
          </>}
        </div>
      )}
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
      <div className="actions">
        <Link className="btn quiet" href={init.no ? `/board/${init.board}/${init.no}` : `/board/${init.board}`}>{t("common.cancel")}</Link>
        <button type="submit" className="btn solid" disabled={busy || !!blockedMsg}>{busy ? t("comments.posting") : !isNew ? t("common.save") : pub === "later" ? t("boardForm.schedule2") : t("boardForm.post")}</button>
      </div>
    </form>
  );
}
