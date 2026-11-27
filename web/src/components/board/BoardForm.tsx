"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { setStored, useStored } from "@/lib/useStored";
import { MediaPanel, type EFile, type EPhoto } from "../admin/MediaPanel";
import { AiPanel } from "../admin/AiPanel";
import type { RichHandle } from "../admin/RichEditor";

const RichEditor = dynamic(() => import("../admin/RichEditor").then((m) => m.RichEditor), { ssr: false, loading: () => <div className="rich rich-loading">편집기를 불러오는 중…</div> });

export type BoardFormInit = {
  board: string; boardName: string; no?: number; title: string; body: string; secret: boolean; ai?: "help" | "write"; allowAi?: boolean;
  allowSecret: boolean; allowFiles: boolean; timed: boolean; needPhoto?: boolean; photos?: Record<string, EPhoto>; files?: EFile[];
  minPub: string; defaultPub: string; defaultExp: string; // datetime-local 값(서버에서 계산)
};

/* 게시판 글쓰기·고치기. 공개 예정·사라지는 시각은 새 글에서만 정하고, 정한 글은 제목을 바꿀 수 없다. */
export function BoardForm({ init, blockedMsg }: { init: BoardFormInit; blockedMsg?: string }) {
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
    if (!title.trim()) { setErr("제목을 써 주세요."); return; }
    if (!body.trim()) { setErr("내용을 써 주세요."); return; }
    setBusy(true);
    if (isNew && poll.on && poll.options.filter((o) => o.trim()).length < 2) { setErr("투표에 고를 것을 두 개 이상 써 주세요."); return; }
    const payload = { board: init.board, no: init.no, title, body, secret, photos, files, ai: aiLabel, ...(isNew && poll.on ? { poll: { options: poll.options, multi: poll.multi, ...(poll.end ? { endsAt: new Date(poll.endsAt).toISOString() } : {}) } } : {}),
      ...(isNew ? { publishAt: pub === "later" ? new Date(pubAt).toISOString() : null, expireAt: exp === "set" ? new Date(expAt).toISOString() : null } : {}) };
    const r = await fetch("/api/boards/posts", { method: isNew ? "POST" : "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }).then((x) => x.json()).catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    router.push(r.url); router.refresh();
  };

  return (
    <form className="form-grid" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {blockedMsg && <div className="banner warn"><span>{blockedMsg}</span></div>}
      <label className="field"><span>제목</span>
        <input type="text" value={title} maxLength={80} readOnly={titleLocked} onChange={(e) => setTitle(e.target.value)} autoFocus={isNew} />
        {titleLocked && <small className="hint">공개 예정이거나 사라지는 글이라 제목을 바꿀 수 없어요.</small>}
      </label>
      <div className="field"><span id="bbodyLabel">내용</span>
        <div className="editor-head">
          <div className="seg mode-seg" role="radiogroup" aria-label="편집 방식">
            <label><input type="radio" name="bmode" checked={editMode === "rich"} onChange={() => { setStored("editorMode", "rich"); setRichKey((k) => k + 1); }} /><span>WYSIWYG</span></label>
            <label><input type="radio" name="bmode" checked={editMode === "md"} onChange={() => setStored("editorMode", "md")} /><span>마크다운</span></label>
          </div>
        </div>
        {/* 내 API 키를 넣은 회원만 쓸 수 있다(요금은 각자) */}
        {init.allowAi && <AiPanel board={init.board} body={body} title={title} onInsert={(md) => { setAiChars((n) => n + md.length); insert(md); }} onReplace={(md) => { setAiChars(md.length); setBody(md); setRichKey((k) => k + 1); }} />}
        {editMode === "rich"
          ? <RichEditor key={richKey} value={body} onChange={setBody} photos={photos} handle={rich} labelledBy="bbodyLabel" />
          : <textarea ref={ta} rows={12} value={body} maxLength={20000} aria-labelledby="bbodyLabel" onChange={(e) => setBody(e.target.value)} />}
        <small className="hint">{editMode === "rich" ? "보이는 그대로 써요. 언제든 마크다운으로 바꿔 고칠 수 있어요." : "마크다운으로 써요."} 2만 자까지.</small>
      </div>
      {init.needPhoto && <p className="hint need-photo">이 게시판은 사진 게시판이에요. 사진을 한 장 이상 올려 주세요. 첫 사진이 목록에 보여요.</p>}
      {init.allowFiles && <MediaPanel board={init.board} limitNote="한 장에 20MB까지." photos={photos} setPhotos={setPhotos} cover={undefined} setCover={() => {}} files={files} setFiles={setFiles} insert={insert} removeFromBody={removeFromBody} />}
      <div className="opts">
        {aiLabel && (
          <div className="field ai-label-field">
            <span>AI 표시</span>
            <div className="seg" role="radiogroup" aria-label="AI 표시">
              <label><input type="radio" name="bai" checked={aiLabel === "help"} onChange={() => setAiPick("help")} /><span>AI 도움</span></label>
              <label><input type="radio" name="bai" checked={aiLabel === "write"} onChange={() => setAiPick("write")} /><span>AI 작성</span></label>
            </div>
            <small className="hint">AI로 쓴 내용이 들어가서 글 제목 옆에 표시돼요. 일부만 도움을 받았으면 &lsquo;AI 도움&rsquo;, 절반 이상을 AI가 썼으면 &lsquo;AI 작성&rsquo;이에요.{aiAuto && !aiPick ? ` 지금은 넣은 분량으로 '${aiAuto === "write" ? "AI 작성" : "AI 도움"}'을 골라 두었어요.` : ""}</small>
          </div>
        )}
        {init.allowSecret && <label className="check"><input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />비밀글 (쓴 사람과 운영진만 볼 수 있어요)</label>}
        {isNew && (
          <>
            <div className="field"><span>공개 시각</span>
              <div className="seg" role="radiogroup" aria-label="공개 시각">
                <label><input type="radio" name="pub" checked={pub === "now"} onChange={() => setPub("now")} /><span>지금 공개</span></label>
                <label><input type="radio" name="pub" checked={pub === "later"} onChange={() => setPub("later")} /><span>예약</span></label>
              </div>
              {pub === "later" && <input type="datetime-local" value={pubAt} min={init.minPub} onChange={(e) => setPubAt(e.target.value)} aria-label="공개할 날짜와 시각" style={{ maxWidth: 260 }} />}
            </div>
            <div className="field"><span>사라지는 시각</span>
              <div className="seg" role="radiogroup" aria-label="사라지는 시각">
                <label><input type="radio" name="exp" checked={exp === "none"} onChange={() => setExp("none")} /><span>사라지지 않음</span></label>
                <label><input type="radio" name="exp" checked={exp === "set"} onChange={() => setExp("set")} /><span>시각 정하기</span></label>
              </div>
              {exp === "set" && <>
                <input type="datetime-local" value={expAt} onChange={(e) => setExpAt(e.target.value)} aria-label="사라질 날짜와 시각" style={{ maxWidth: 260 }} />
                <small className="hint">공개된 뒤 최소 1시간은 보여야 해요. 사라진 뒤에도 제목은 남고, 내용은 서버에 보관돼요.</small>
              </>}
            </div>
            {willLock && <p className="hint" style={{ margin: 0 }}>공개 예정이거나 사라지는 글은 올린 뒤 제목을 바꿀 수 없어요.</p>}
          </>
        )}
      </div>
      {isNew && (
        <div className="field poll-edit"><span>투표</span>
          <label className="check"><input type="checkbox" checked={poll.on} onChange={(e) => setPoll({ ...poll, on: e.target.checked })} />이 글에 투표 넣기 (올린 뒤에는 바꿀 수 없어요)</label>
          {poll.on && <>
            {poll.options.map((o, i) => (
              <div key={i} className="poll-edit-row">
                <input type="text" value={o} maxLength={60} placeholder={`고를 것 ${i + 1}`} aria-label={`고를 것 ${i + 1}`} onChange={(e) => setPoll({ ...poll, options: poll.options.map((x, j) => (j === i ? e.target.value : x)) })} />
                {poll.options.length > 2 && <button type="button" className="btn quiet" aria-label={`고를 것 ${i + 1} 빼기`} onClick={() => setPoll({ ...poll, options: poll.options.filter((_, j) => j !== i) })}>빼기</button>}
              </div>
            ))}
            {poll.options.length < 6 && <button type="button" className="btn quiet poll-add" onClick={() => setPoll({ ...poll, options: [...poll.options, ""] })}>고를 것 더하기</button>}
            <div className="poll-edit-row">
              <label className="check"><input type="checkbox" checked={poll.multi} onChange={(e) => setPoll({ ...poll, multi: e.target.checked })} />여러 개 고를 수 있게</label>
            </div>
            <div className="poll-edit-row">
              <label className="check"><input type="checkbox" checked={poll.end} onChange={(e) => setPoll({ ...poll, end: e.target.checked })} />마감 시각 정하기</label>
              {poll.end && <input type="datetime-local" value={poll.endsAt} min={init.minPub} aria-label="투표 마감 날짜와 시각" onChange={(e) => setPoll({ ...poll, endsAt: e.target.value })} style={{ maxWidth: 260 }} />}
              {!poll.end && <span className="hint">마감 없이 계속 받아요.</span>}
            </div>
          </>}
        </div>
      )}
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
      <div className="actions">
        <Link className="btn quiet" href={init.no ? `/board/${init.board}/${init.no}` : `/board/${init.board}`}>취소</Link>
        <button type="submit" className="btn solid" disabled={busy || !!blockedMsg}>{busy ? "올리는 중…" : !isNew ? "저장" : pub === "later" ? "예약하기" : "올리기"}</button>
      </div>
    </form>
  );
}
