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
import { tNow, useT, useZone } from "@/i18n/client";
import { fromLocalInput, toLocalInput } from "@/lib/zone";
import { EditorLoading } from "@/components/EditorLoading";
import { rich as richText } from "@/i18n/rich";

// WYSIWYG 편집기는 무거워서 고를 때만 불러온다
const RichEditor = dynamic(() => import("./RichEditor").then((m) => m.RichEditor), { ssr: false, loading: () => <EditorLoading /> });

type Draft = { title: string; slug: string; body: string; excerpt: string; category: string; parent: string; photos: Record<string, EPhoto>; cover?: EPhoto; files: EFile[]; at: string };
const draftAgo = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? tNow("public", "time.justNow") : m < 60 ? tNow("public", "time.minutesAgo", { n: m }) : m < 1440 ? tNow("public", "time.hoursAgo", { n: Math.floor(m / 60) }) : tNow("public", "time.daysAgo", { n: Math.floor(m / 1440) }); };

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
  return r.json().catch(() => ({ error: tNow("admin", "common.badResponse") })) as Promise<{ ok?: boolean; error?: string; url?: string; html?: string }>;
}

/* 글쓰기·페이지 편집: 마크다운(왼쪽) + 미리보기(오른쪽, 저장할 때와 같은 변환). 휴대폰에서는 쓰기/미리보기 탭. */
export function Editor({ init, categories, topPages, seriesList = [] }: { init: EditorInit; categories: Opt[]; topPages: Opt[]; seriesList?: { name: string; next: number }[] }) {
  const tt = useT("admin");
  const z = useZone();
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
  const [when, setWhen] = useState(() => toLocalInput(z, init.defaultWhen));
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
          publishedAt: pub === "later" ? fromLocalInput(z, when) ?? new Date().toISOString() : pub === "now" && !init.isNew && init.status === "published" && !scheduled ? init.publishedAt : new Date().toISOString(),
        })
      : await send("POST", "/api/admin/pages", { isNew: init.isNew, id: slug, title, body, parent: parent || undefined });
    setBusy(false);
    if (r.error) { setMsg({ text: r.error, err: true }); return; }
    dirty.current = false;
    touched.current = false;
    clearDraft();
    if (init.mode === "post" && pub === "draft") { setMsg({ text: tt("editor.savedAsADraft") }); if (init.isNew) router.replace(`/admin/write?slug=${slug}`); return; }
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

  const submitLabel = init.mode === "page" ? (init.isNew ? tt("editor.createPage") : tt("editor.savePage")) : pub === "draft" ? tt("postState.draft") : pub === "later" ? tt("editor.schedule") : init.isNew ? tt("postState.published") : tt("editor.publishChanges");

  return (
    <form className="form-grid" style={{ maxWidth: "none" }} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} onInput={touch} onChange={touch}>
      {offered && !draftSeen && (
        <div className="banner draft-banner" role="status">
          <span>{tt("editor.unsavedDraft", { ago: draftAgo(offered.at), title: offered.title || tt("editor.untitled") })}</span>
          <span className="btn-row">
            <button type="button" className="btn solid" onClick={() => restore(offered)}>{tt("editor.restore")}</button>
            <button type="button" className="btn quiet" onClick={() => { clearDraft(); setDraftSeen(true); }}>{tt("polish.discard")}</button>
          </span>
        </div>
      )}
      <label className="field"><span>{tt("admin.title")}</span><input type="text" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} autoFocus={init.isNew} /></label>
      <div className="form-row">
        <label className="field"><span>{tt("adminPages.address")}</span>
          <input type="text" value={slug} disabled={!init.isNew} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} aria-describedby="slugHint" />
          <small id="slugHint" className="hint slug-hint" title={tt("editor.lowercaseLettersNumbersAnd")}>{init.mode === "post" ? `/posts/${slug || "…"}` : `/${parent ? `${parent}/` : ""}${slug || "…"}`}{init.isNew ? tt("editor.cantBeChangedAfter") : ""}</small>
        </label>
        {init.mode === "post" ? (
          <label className="field"><span>{tt("adminMenu.category")}</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
          </label>
        ) : (
          <label className="field"><span>{tt("editor.menuPosition")}</span>
            <select value={parent} disabled={!init.isNew} onChange={(e) => setParent(e.target.value)}>
              <option value="">{tt("editor.topLevelMenuLevel")}</option>
              {topPages.filter((p) => p.value !== slug).map((p) => <option key={p.value} value={p.value}>{tt("editor.underLevel2", { label: p.label })}</option>)}
            </select>
            <small className="hint">{tt("editor.pagesGoUpTo")}</small>
          </label>
        )}
      </div>

      <div className="field"><span id="bodyLabel">{tt("editor.body")}</span>
        <div className="editor-head">
          <div className="seg mode-seg" role="radiogroup" aria-label={tt("editor.editingMode")}>
            <label><input type="radio" name="emode" checked={editMode === "rich"} onChange={() => { setStored("editorMode", "rich"); setRichKey((k) => k + 1); }} /><span>WYSIWYG</span></label>
            <label><input type="radio" name="emode" checked={editMode === "md"} onChange={() => setStored("editorMode", "md")} /><span>{tt("editor.markdown")}</span></label>
          </div>
          {editMode === "md" && (
            <div className="editor-tabs" role="group" aria-label={tt("editor.editorView")}>
              <button type="button" aria-pressed={view === "write"} onClick={() => setView("write")}>{tt("editor.write")}</button>
              <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")}>{tt("tSkinAdmin.preview")}</button>
            </div>
          )}
          <PolishPanel body={body} title={title} onApply={(md) => { touched.current = true; setBody(md); setRichKey((k) => k + 1); }} />
        </div>
        {editMode === "rich" ? (
          <RichEditor key={richKey} value={body} onChange={(md) => { touched.current = true; setBody(md); }} photos={photos} handle={rich} labelledBy="bodyLabel" onPhoto={init.mode === "post" ? () => document.getElementById("mpPhotoInput")?.click() : undefined} />
        ) : (
          <div className="editor" data-view={view}>
            <textarea ref={ta} aria-labelledby="bodyLabel" spellCheck={false} value={body} onChange={(e) => setBody(e.target.value)} />
            <div className="preview prose" aria-label={tt("tSkinAdmin.preview")} dangerouslySetInnerHTML={{ __html: preview }} />
          </div>
        )}
        <small className="hint">{editMode === "rich"
          ? tt("editor.writeAsItWill")
          : <>{richText(tt("editor.wrapCodeInThree"), { code: <code>```</code>, code2: <code>{tt("editor.photoNumber")}</code> })}</>}</small>
      </div>

      {init.mode === "post" && <MediaPanel photos={photos} setPhotos={setPhotos} cover={cover} setCover={setCover} files={files} setFiles={setFiles} insert={insert} removeFromBody={removeFromBody} />}

      {init.mode === "post" && (
        <div className="opts">
          <label className="field"><span>{tt("editor.oneLineSummary")}</span><input type="text" value={excerpt} maxLength={200} placeholder={tt("editor.ifEmptyItsMade")} onChange={(e) => setExcerpt(e.target.value)} /></label>
          <div className="field series-field"><span>{tt("editor.series")}</span>
            <div className="series-row">
              <input type="text" list="series-names" value={series} maxLength={40} placeholder={tt("editor.leaveEmptyIfIts")} aria-label={tt("editor.seriesName")}
                onChange={(e) => { const v = e.target.value; setSeries(v); const hit = seriesList.find((s) => s.name === v); if (hit && init.isNew && !seriesNo) setSeriesNo(String(hit.next)); }} />
              <datalist id="series-names">{seriesList.map((s) => <option key={s.name} value={s.name} />)}</datalist>
              <label className="series-no"><input type="number" min={1} max={999} value={seriesNo} placeholder="1" aria-label={tt("editor.part")} disabled={!series.trim()} onChange={(e) => setSeriesNo(e.target.value)} /><span>{tt("editor.text")}</span></label>
            </div>
            <small className="hint">{tt("editor.postsWithTheSame")}</small>
          </div>
          <div className="field"><span>{tt("postState.published")}</span>
            <div className="seg" role="radiogroup" aria-label={tt("editor.publishMode")}>
              {([["now", tt("editor.publishNow")], ["later", tt("editor.schedule2")], ["draft", tt("postState.draft")]] as const).map(([v, l]) => (
                <label key={v}><input type="radio" name="pub" checked={pub === v} onChange={() => setPub(v)} /><span>{l}</span></label>
              ))}
            </div>
            {pub === "later" && <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label={tt("editor.publishDateAndTime")} style={{ maxWidth: 260 }} />}
          </div>
          <SeoBox slug={slug} title={title} excerpt={excerpt} body={body} seoTitle={seoTitle} setSeoTitle={setSeoTitle} seoDesc={seoDesc} setSeoDesc={setSeoDesc} noindex={noindex} setNoindex={setNoindex} />
          <label className="check"><input type="checkbox" checked={obsidian} onChange={(e) => setObsidian(e.target.checked)} />{tt("editor.alsoRecordToObsidian", { folder: site.vault.folder })}</label>
        </div>
      )}

      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"} style={{ margin: 0 }}>{msg.text}</p>}
      <div className="actions" style={{ justifyContent: "space-between" }}>
        <span>
          {!init.isNew && !confirmDel && <button type="button" className="btn danger" onClick={() => setConfirmDel(true)}>{tt("menuAdmin.delete2")}</button>}
          {confirmDel && (
            <span className="inline-confirm" style={{ marginTop: 0 }}>
              <span>{init.mode === "post" ? tt("editor.deleteThisPostAnd") : tt("editor.deleteThisPageItll")}</span>
              <button type="button" className="btn danger" disabled={busy} onClick={del}>{tt("menuAdmin.delete2")}</button>
              <button type="button" className="btn quiet" onClick={() => setConfirmDel(false)}>{tt("menuAdmin.cancel")}</button>
            </span>
          )}
        </span>
        <button type="submit" className="btn solid" disabled={busy}>{busy ? tt("common.saving") : submitLabel}</button>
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
  const tt = useT("admin");
  const siteName = useBrand().name;
  const [open, setOpen] = useState(!!(seoTitle || seoDesc || noindex));
  const t = seoTitle || title || tt("admin.title");
  const auto = excerpt || body.replace(/!\[[^\]]*\]\([^)]*\)|[#>*_`\[\]()]/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
  const d = seoDesc || auto;
  return (
    <details className="seo-box" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>{tt("editor.searchSettings")}{noindex ? tt("editor.hiddenFromSearch") : seoTitle || seoDesc ? tt("editor.custom") : ""}</summary>
      <div className="seo-preview" aria-label={tt("editor.searchResultPreview")}>
        <span className="seo-url">{site.domain} › posts › {slug || tt("adminPages.address")}</span>
        <b className={t.length > S_TITLE ? "long" : undefined}>{t.length > S_TITLE + 8 ? `${t.slice(0, S_TITLE + 8)}…` : t} - {siteName}</b>
        <p>{d.length > S_DESC + 20 ? `${d.slice(0, S_DESC + 20)}…` : d || tt("editor.noSummary")}</p>
      </div>
      <label className="field"><span>{tt("editor.searchTitle")} <small className={`num${(seoTitle || title).length > S_TITLE ? " over" : ""}`}>{(seoTitle || title).length}/{S_TITLE}</small></span>
        <input type="text" value={seoTitle} maxLength={80} placeholder={title || tt("editor.ifEmptyThePost")} onChange={(e) => setSeoTitle(e.target.value)} /></label>
      <label className="field"><span>{tt("editor.searchDescription")} <small className={`num${d.length > S_DESC ? " over" : ""}`}>{d.length}/{S_DESC}</small></span>
        <textarea rows={2} value={seoDesc} maxLength={200} placeholder={auto || tt("editor.ifEmptyTheOne")} onChange={(e) => setSeoDesc(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={noindex} onChange={(e) => setNoindex(e.target.checked)} />{tt("editor.dontShowThisPost")}</label>
      <small className="hint">{tt("editor.titlesUnderCharactersAnd", { S_TITLE, S_DESC })}</small>
    </details>
  );
}
