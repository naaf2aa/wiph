"use client";

import { site } from "@/site";
import { useBrand } from "../brand-context";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { setStored, useStored } from "@/lib/useStored";
import { MediaPanel, type EFile, type EPhoto } from "./MediaPanel";
import { PolishPanel } from "./Polish";
import type { RichHandle } from "./RichEditor";

// WYSIWYG 편집기는 무거워서 고를 때만 불러온다
const RichEditor = dynamic(() => import("./RichEditor").then((m) => m.RichEditor), { ssr: false, loading: () => <div className="rich rich-loading">편집기를 불러오는 중…</div> });

type Draft = { title: string; slug: string; body: string; excerpt: string; category: string; parent: string; photos: Record<string, EPhoto>; cover?: EPhoto; files: EFile[]; at: string };
const draftAgo = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };

type Opt = { value: string; label: string };
export type EditorInit = {
  mode: "post" | "page";
  series?: string;
  seriesNo?: number;
  isNew: boolean;
  slug: string;
  title: string;
  body: string;
  excerpt?: string;
  seoTitle?: string;
  seoDescription?: string;
  noindex?: boolean;
  category?: string;
  status?: "draft" | "published";
  publishedAt?: string; // ISO
  obsidian?: boolean;
  parent?: string;
  photos?: Record<string, EPhoto>;
  cover?: EPhoto;
  files?: EFile[];
  scheduled?: boolean; // 서버에서 계산: 발행 시각이 미래인지
  defaultWhen: string; // 예약 칸의 처음 값(ISO)
};

async function send(method: string, url: string, body: unknown) {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." })) as Promise<{ ok?: boolean; error?: string; url?: string; html?: string }>;
}
const toLocal = (iso: string) => { const d = new Date(iso); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

/* 글쓰기·페이지 편집: 마크다운(왼쪽) + 미리보기(오른쪽, 저장할 때와 같은 변환). 휴대폰에서는 쓰기/미리보기 탭. */
export function Editor({ init, categories, topPages, seriesList = [] }: { init: EditorInit; categories: Opt[]; topPages: Opt[]; seriesList?: { name: string; next: number }[] }) {
  const router = useRouter();
  const [series, setSeries] = useState(init.series ?? "");
  const [seriesNo, setSeriesNo] = useState(String(init.seriesNo ?? ""));
  const [title, setTitle] = useState(init.title);
  const [slug, setSlug] = useState(init.slug);
  const [body, setBody] = useState(init.body);
  const [excerpt, setExcerpt] = useState(init.excerpt ?? "");
  const [seoTitle, setSeoTitle] = useState(init.seoTitle ?? "");
  const [seoDesc, setSeoDesc] = useState(init.seoDescription ?? "");
  const [noindex, setNoindex] = useState(!!init.noindex);
  const [category, setCategory] = useState(init.category ?? categories[0]?.value ?? "");
  const [parent, setParent] = useState(init.parent ?? "");
  const scheduled = !!init.scheduled;
  const [pub, setPub] = useState<"now" | "later" | "draft">(init.status === "draft" ? "draft" : scheduled ? "later" : "now");
  const [when, setWhen] = useState(toLocal(init.defaultWhen));
  const [obsidian, setObsidian] = useState(init.obsidian ?? true);
  const [preview, setPreview] = useState("");
  const [view, setView] = useState<"write" | "preview">("write");
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const [photos, setPhotos] = useState<Record<string, EPhoto>>(init.photos ?? {});
  const [cover, setCover] = useState<EPhoto | undefined>(init.cover);
  const [files, setFiles] = useState<EFile[]>(init.files ?? []);
  const ta = useRef<HTMLTextAreaElement>(null);
  const rich = useRef<RichHandle | null>(null);
  const editMode = useStored("editorMode", "rich") === "md" ? "md" : "rich";
  const [richKey, setRichKey] = useState(0); // 바깥에서 본문을 바꾸면(사진 빼기, 임시저장 불러오기) WYSIWYG를 새로 그린다
  // 커서 자리에 한 줄을 넣는다(앞뒤 빈 줄 포함)
  const insert = (line: string) => {
    if (editMode === "rich" && rich.current) { rich.current.insertMarkdown(line); return; }
    const el = ta.current;
    setBody((b) => {
      const at = el ? el.selectionStart : b.length;
      const before = b.slice(0, at).replace(/\s*$/, ""), after = b.slice(at).replace(/^\s*/, "");
      return `${before}${before ? "\n\n" : ""}${line}\n\n${after}`;
    });
  };
  const removeFromBody = (id: string) => { setBody((b) => b.replace(new RegExp(`\\n*!\\[\\]\\(photo:${id}\\)\\n*`, "g"), "\n\n").trim()); setRichKey((k) => k + 1); };

  // 자동 임시저장: 쓰는 동안 2초마다 이 브라우저에 남긴다. 저장(발행·임시저장)에 성공하면 지운다.
  const draftKey = `dv-draft:${init.mode}:${init.isNew ? "new" : init.slug}`;
  const storedDraft = useStored(draftKey, "");
  const [draftSeen, setDraftSeen] = useState(false);
  const touched = useRef(false);
  const offered = (() => { try { const d = storedDraft ? (JSON.parse(storedDraft) as Draft) : null; return d && (d.body !== init.body || d.title !== init.title) ? d : null; } catch { return null; } })();
  useEffect(() => {
    if (!touched.current) return;
    const t = window.setTimeout(() => setStored(draftKey, JSON.stringify({ title, slug, body, excerpt, category, parent, photos, cover, files, at: new Date().toISOString() } satisfies Draft)), 2000);
    return () => window.clearTimeout(t);
  }, [draftKey, title, slug, body, excerpt, category, parent, photos, cover, files]);
  const restore = (d: Draft) => {
    setTitle(d.title); if (init.isNew) setSlug(d.slug); setBody(d.body); setExcerpt(d.excerpt); setCategory(d.category || category); setParent(d.parent);
    setPhotos(d.photos ?? {}); setCover(d.cover); setFiles(d.files ?? []); setRichKey((k) => k + 1); setDraftSeen(true); touched.current = true;
  };
  const clearDraft = () => { try { localStorage.removeItem(draftKey); } catch { /* 저장소 없음 */ } setStored(draftKey + ":x", String(Date.now())); };

  // 미리보기는 쓰기를 멈추고 0.6초 뒤에 서버에서 만든다
  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const r = await send("POST", "/api/admin/preview", { body, photos });
      if (r.html !== undefined) setPreview(r.html);
    }, 600);
    return () => window.clearTimeout(timer.current);
  }, [body, photos]);

  // 저장하지 않고 나가려 하면 확인
  const dirty = useRef(false);
  useEffect(() => { dirty.current = true; }, [title, body, excerpt, category, parent, pub, when]);
  const touch = () => { touched.current = true; };
  useEffect(() => {
    dirty.current = false;
    const onLeave = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, []);

  const save = async () => {
    setBusy(true); setMsg(null);
    const r = init.mode === "post"
      ? await send("POST", "/api/admin/posts", {
          isNew: init.isNew, slug, title, body, excerpt, category, obsidian, photos, cover, files, seoTitle, seoDescription: seoDesc, noindex, series, seriesNo: Number(seriesNo) || 1,
          status: pub === "draft" ? "draft" : "published",
          publishedAt: pub === "later" ? new Date(when).toISOString() : pub === "now" && !init.isNew && init.status === "published" && !scheduled ? init.publishedAt : new Date().toISOString(),
        })
      : await send("POST", "/api/admin/pages", { isNew: init.isNew, id: slug, title, body, parent: parent || undefined });
    setBusy(false);
    if (r.error) { setMsg({ text: r.error, err: true }); return; }
    dirty.current = false;
    touched.current = false;
    clearDraft();
    if (init.mode === "post" && pub === "draft") { setMsg({ text: "임시저장했어요. 발행 전까지는 사이트에 보이지 않아요." }); if (init.isNew) router.replace(`/admin/write?slug=${slug}`); return; }
    router.push(r.url ?? "/admin"); router.refresh();
  };
  const del = async () => {
    setBusy(true);
    const r = init.mode === "post" ? await send("DELETE", "/api/admin/posts", { slug }) : await send("DELETE", "/api/admin/pages", { id: slug });
    setBusy(false);
    if (r.error) { setMsg({ text: r.error, err: true }); setConfirmDel(false); return; }
    dirty.current = false;
    router.push(init.mode === "post" ? "/admin" : "/admin/pages"); router.refresh();
  };

  const submitLabel = init.mode === "page" ? (init.isNew ? "페이지 만들기" : "페이지 저장") : pub === "draft" ? "임시저장" : pub === "later" ? "예약 발행" : init.isNew ? "발행" : "고친 내용 발행";

  return (
    <form className="form-grid" style={{ maxWidth: "none" }} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} onInput={touch} onChange={touch}>
      {offered && !draftSeen && (
        <div className="banner draft-banner" role="status">
          <span>이 브라우저에 저장하지 않은 내용이 있어요({draftAgo(offered.at)}, 제목 &ldquo;{offered.title || "제목 없음"}&rdquo;).</span>
          <span className="btn-row">
            <button type="button" className="btn solid" onClick={() => restore(offered)}>불러오기</button>
            <button type="button" className="btn quiet" onClick={() => { clearDraft(); setDraftSeen(true); }}>버리기</button>
          </span>
        </div>
      )}
      <label className="field"><span>제목</span><input type="text" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} autoFocus={init.isNew} /></label>
      <div className="form-row">
        <label className="field"><span>주소</span>
          <input type="text" value={slug} disabled={!init.isNew} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} aria-describedby="slugHint" />
          <small id="slugHint" className="hint slug-hint" title="영문 소문자, 숫자, 하이픈. 만든 뒤에는 바꿀 수 없어요.">{init.mode === "post" ? `/posts/${slug || "…"}` : `/${parent ? `${parent}/` : ""}${slug || "…"}`}{init.isNew ? " · 만든 뒤 못 바꿔요" : ""}</small>
        </label>
        {init.mode === "post" ? (
          <label className="field"><span>카테고리</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
          </label>
        ) : (
          <label className="field"><span>메뉴 위치</span>
            <select value={parent} disabled={!init.isNew} onChange={(e) => setParent(e.target.value)}>
              <option value="">최상단 메뉴 (1단계)</option>
              {topPages.filter((p) => p.value !== slug).map((p) => <option key={p.value} value={p.value}>{p.label} 아래 (2단계)</option>)}
            </select>
            <small className="hint">페이지는 2단계까지예요. 위치는 만든 뒤 바꿀 수 없어요.</small>
          </label>
        )}
      </div>

      <div className="field"><span id="bodyLabel">본문</span>
        <div className="editor-head">
          <div className="seg mode-seg" role="radiogroup" aria-label="편집 방식">
            <label><input type="radio" name="emode" checked={editMode === "rich"} onChange={() => { setStored("editorMode", "rich"); setRichKey((k) => k + 1); }} /><span>WYSIWYG</span></label>
            <label><input type="radio" name="emode" checked={editMode === "md"} onChange={() => setStored("editorMode", "md")} /><span>마크다운</span></label>
          </div>
          {editMode === "md" && (
            <div className="editor-tabs" role="group" aria-label="에디터 보기">
              <button type="button" aria-pressed={view === "write"} onClick={() => setView("write")}>쓰기</button>
              <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")}>미리보기</button>
            </div>
          )}
          <PolishPanel body={body} title={title} onApply={(md) => { touched.current = true; setBody(md); setRichKey((k) => k + 1); }} />
        </div>
        {editMode === "rich" ? (
          <RichEditor key={richKey} value={body} onChange={(md) => { touched.current = true; setBody(md); }} photos={photos} handle={rich} labelledBy="bodyLabel" onPhoto={init.mode === "post" ? () => document.getElementById("mpPhotoInput")?.click() : undefined} />
        ) : (
          <div className="editor" data-view={view}>
            <textarea ref={ta} aria-labelledby="bodyLabel" spellCheck={false} value={body} onChange={(e) => setBody(e.target.value)} />
            <div className="preview prose" aria-label="미리보기" dangerouslySetInnerHTML={{ __html: preview }} />
          </div>
        )}
        <small className="hint">{editMode === "rich"
          ? "보이는 그대로 써요. 저장은 마크다운으로 되고, 언제든 마크다운으로 바꿔 고칠 수 있어요. 사진은 아래에서 올리면 커서 자리에 들어가요. 쓰는 내용은 2초마다 이 브라우저에 임시로 남아요."
          : <>코드는 <code>```</code> 세 개로 감싸고 첫 줄에 언어(arduino, cpp, py, js 등)를 써요. 사진은 아래에서 올리면 커서 자리에 <code>![](photo:번호)</code>로 들어가요. 쓰는 내용은 2초마다 이 브라우저에 임시로 남아요.</>}</small>
      </div>

      {init.mode === "post" && <MediaPanel photos={photos} setPhotos={setPhotos} cover={cover} setCover={setCover} files={files} setFiles={setFiles} insert={insert} removeFromBody={removeFromBody} />}

      {init.mode === "post" && (
        <div className="opts">
          <label className="field"><span>한 줄 요약</span><input type="text" value={excerpt} maxLength={200} placeholder="비워 두면 본문 첫 문단에서 만들어요" onChange={(e) => setExcerpt(e.target.value)} /></label>
          <div className="field series-field"><span>연재</span>
            <div className="series-row">
              <input type="text" list="series-names" value={series} maxLength={40} placeholder="연재가 아니면 비워 두세요 (예: 식물재배기 만들기)" aria-label="연재 이름"
                onChange={(e) => { const v = e.target.value; setSeries(v); const hit = seriesList.find((s) => s.name === v); if (hit && init.isNew && !seriesNo) setSeriesNo(String(hit.next)); }} />
              <datalist id="series-names">{seriesList.map((s) => <option key={s.name} value={s.name} />)}</datalist>
              <label className="series-no"><input type="number" min={1} max={999} value={seriesNo} placeholder="1" aria-label="몇 화" disabled={!series.trim()} onChange={(e) => setSeriesNo(e.target.value)} /><span>화</span></label>
            </div>
            <small className="hint">같은 이름의 글끼리 묶여, 글 아래에 연재 목록과 이전 화·다음 화가 보여요.</small>
          </div>
          <div className="field"><span>발행</span>
            <div className="seg" role="radiogroup" aria-label="발행 방식">
              {([["now", "지금 발행"], ["later", "예약"], ["draft", "임시저장"]] as const).map(([v, l]) => (
                <label key={v}><input type="radio" name="pub" checked={pub === v} onChange={() => setPub(v)} /><span>{l}</span></label>
              ))}
            </div>
            {pub === "later" && <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="발행할 날짜와 시각" style={{ maxWidth: 260 }} />}
          </div>
          <SeoBox slug={slug} title={title} excerpt={excerpt} body={body} seoTitle={seoTitle} setSeoTitle={setSeoTitle} seoDesc={seoDesc} setSeoDesc={setSeoDesc} noindex={noindex} setNoindex={setNoindex} />
          <label className="check"><input type="checkbox" checked={obsidian} onChange={(e) => setObsidian(e.target.checked)} />Obsidian에도 기록 (매일 새벽 4시에 볼트 {site.vault.folder} 폴더로 보내요)</label>
        </div>
      )}

      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"} style={{ margin: 0 }}>{msg.text}</p>}
      <div className="actions" style={{ justifyContent: "space-between" }}>
        <span>
          {!init.isNew && !confirmDel && <button type="button" className="btn danger" onClick={() => setConfirmDel(true)}>지우기</button>}
          {confirmDel && (
            <span className="inline-confirm" style={{ marginTop: 0 }}>
              <span>{init.mode === "post" ? "이 글과 댓글을 모두 지울까요? 되돌릴 수 없어요." : "이 페이지를 지울까요? 메뉴에서도 빠져요."}</span>
              <button type="button" className="btn danger" disabled={busy} onClick={del}>지우기</button>
              <button type="button" className="btn quiet" onClick={() => setConfirmDel(false)}>취소</button>
            </span>
          )}
        </span>
        <button type="submit" className="btn solid" disabled={busy}>{busy ? "저장하는 중…" : submitLabel}</button>
      </div>
    </form>
  );
}

/* 글마다 검색 설정: 검색 결과 미리보기(구글 모양)와 글자 수. 비우면 제목·요약을 그대로 쓴다 */
const S_TITLE = 40, S_DESC = 110;
function SeoBox({ slug, title, excerpt, body, seoTitle, setSeoTitle, seoDesc, setSeoDesc, noindex, setNoindex }: {
  slug: string; title: string; excerpt: string; body: string;
  seoTitle: string; setSeoTitle: (v: string) => void; seoDesc: string; setSeoDesc: (v: string) => void; noindex: boolean; setNoindex: (v: boolean) => void;
}) {
  const siteName = useBrand().name;
  const [open, setOpen] = useState(!!(seoTitle || seoDesc || noindex));
  const t = seoTitle || title || "제목";
  const auto = excerpt || body.replace(/!\[[^\]]*\]\([^)]*\)|[#>*_`\[\]()]/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
  const d = seoDesc || auto;
  return (
    <details className="seo-box" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>검색 설정{noindex ? " · 검색에 안 나옴" : seoTitle || seoDesc ? " · 따로 정함" : ""}</summary>
      <div className="seo-preview" aria-label="검색 결과 미리보기">
        <span className="seo-url">{site.domain} › posts › {slug || "주소"}</span>
        <b className={t.length > S_TITLE ? "long" : undefined}>{t.length > S_TITLE + 8 ? `${t.slice(0, S_TITLE + 8)}…` : t} - {siteName}</b>
        <p>{d.length > S_DESC + 20 ? `${d.slice(0, S_DESC + 20)}…` : d || "요약이 없어요."}</p>
      </div>
      <label className="field"><span>검색 제목 <small className={`num${(seoTitle || title).length > S_TITLE ? " over" : ""}`}>{(seoTitle || title).length}/{S_TITLE}</small></span>
        <input type="text" value={seoTitle} maxLength={80} placeholder={title || "비워 두면 글 제목을 써요"} onChange={(e) => setSeoTitle(e.target.value)} /></label>
      <label className="field"><span>검색 설명 <small className={`num${d.length > S_DESC ? " over" : ""}`}>{d.length}/{S_DESC}</small></span>
        <textarea rows={2} value={seoDesc} maxLength={200} placeholder={auto || "비워 두면 한 줄 요약을 써요"} onChange={(e) => setSeoDesc(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={noindex} onChange={(e) => setNoindex(e.target.checked)} />이 글은 검색에 내보내지 않기 (사이트에서는 그대로 보여요)</label>
      <small className="hint">한글 제목은 {S_TITLE}자, 설명은 {S_DESC}자 안쪽이 검색 결과에서 잘리지 않아요.</small>
    </details>
  );
}
