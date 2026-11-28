"use client";

import Link from "next/link";
import { useState } from "react";
import { ask, photoType, putToS3, waitReady, type EPhoto } from "./MediaPanel";
import { parseNote } from "@/lib/obsidian";
import { tNow, useT } from "@/i18n/client";

/* 관리 > 가져오기. 웹 주소(서버가 읽어 옴)와 Obsidian 노트(브라우저에서 읽어 사진을 올림)를 같은 곳으로 저장한다.
   저장할 곳: 임시 글(카테고리 고르기) 또는 AI로 작성의 자료 라이브러리. */
type Dest = "draft" | "evidence";
type Item = {
  id: string; from: "url" | "note"; title: string; markdown: string; photos: Record<string, EPhoto>;
  source?: string; siteName?: string; date?: string; note?: string;
  state: "read" | "photos" | "ready" | "fail" | "saved"; msg?: string; slug?: string; on: boolean;
};

async function post(body: Record<string, unknown>) {
  const r = await fetch("/api/admin/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: tNow("admin", "common.badResponse") }));
  if (!r.ok) throw new Error(j.error ?? tNow("admin", "apiAdminImport.couldntImport"));
  return j;
}
let seq = 0;
const nid = () => `i${++seq}`;

export function ImportAdmin({ categories }: { categories: { id: string; name: string }[] }) {
  const t = useT("admin");
  const [dest, setDest] = useState<Dest>("draft");
  const [cat, setCat] = useState(categories[0]?.id ?? "");
  const [urls, setUrls] = useState("");
  const [canonical, setCanonical] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [vault, setVault] = useState<{ notes: File[]; files: Map<string, File> } | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const upd = (id: string, f: Partial<Item>) => setItems((l) => l.map((x) => (x.id === id ? { ...x, ...f } : x)));

  /* ── 웹 주소 ── */
  async function readUrls() {
    const list = [...new Set(urls.split(/\s+/).map((s) => s.trim()).filter((s) => /^https?:\/\//.test(s)))].slice(0, 10);
    if (!list.length) { setMsg({ text: t("importAdmin.enterAddressesStartingWith"), err: true }); return; }
    setBusy("url"); setMsg(null);
    for (const u of list) {
      const id = nid();
      setItems((l) => [...l, { id, from: "url", title: u, markdown: "", photos: {}, source: u, state: "read", on: true }]);
      try {
        const j = await post({ action: "url", url: u }) as { title: string; markdown: string; source: string; siteName?: string; published?: string; photos: { num: string; id: string }[]; skipped: number };
        upd(id, { title: j.title, markdown: j.markdown, source: j.source, siteName: j.siteName, date: j.published, state: j.photos.length ? "photos" : "ready", msg: j.photos.length ? t("importAdmin.convertingPhotos", { n: j.photos.length }) : undefined, note: j.skipped ? t("importAdmin.photosThatCouldntBe", { skipped: j.skipped }) : undefined });
        if (j.photos.length) {
          const photos: Record<string, EPhoto> = {};
          let missing = 0;
          await Promise.all(j.photos.map(async (p) => {
            try { const r = await waitReady(p.id); photos[p.num] = { key: `media/${p.id}`, w: r.w, h: r.h, exif: r.exif }; } catch { missing++; }
          }));
          const md = missing ? j.markdown.replace(/^!\[\]\(photo:(\d+)\)$/gm, (m, n: string) => (photos[n] ? m : "")) : j.markdown;
          upd(id, { photos, markdown: md, state: "ready", msg: missing ? t("importAdmin.photosCouldntBeConverted", { missing }) : undefined });
        }
      } catch (e) { upd(id, { state: "fail", msg: (e as Error).message }); }
    }
    setBusy(""); setUrls("");
  }

  /* ── Obsidian ── */
  function chooseVault(fl: FileList | null) {
    if (!fl?.length) return;
    const all = Array.from(fl).filter((f) => !/(^|\/)\.(obsidian|trash|git)\//.test((f as File & { webkitRelativePath?: string }).webkitRelativePath ?? ""));
    const notes = all.filter((f) => /\.md$/i.test(f.name)).sort((a, b) => b.lastModified - a.lastModified);
    const files = new Map(all.filter((f) => !/\.md$/i.test(f.name)).map((f) => [f.name.normalize("NFC"), f]));
    setVault({ notes, files });
    setPick(new Set(notes.slice(0, 20).map((f) => f.name + f.lastModified)));
    setMsg(notes.length ? null : { text: t("importAdmin.noNotesMdIn"), err: true });
  }
  async function readNotes() {
    if (!vault) return;
    const chosen = vault.notes.filter((f) => pick.has(f.name + f.lastModified)).slice(0, 50);
    if (!chosen.length) { setMsg({ text: t("importAdmin.chooseNotesToImport"), err: true }); return; }
    setBusy("note"); setMsg(null);
    for (const f of chosen) {
      const id = nid();
      const n = parseNote(f.name, await f.text());
      setItems((l) => [...l, { id, from: "note", title: n.title, markdown: "", photos: {}, date: n.date, state: n.images.length ? "photos" : "ready", on: true, msg: n.images.length ? t("importAdmin.uploadingPhotos", { n: n.images.length }) : undefined }]);
      const photos: Record<string, EPhoto> = {}, nums = new Map<string, string>();
      let missing = 0;
      for (const name of n.images) {
        const file = vault.files.get(name.normalize("NFC"));
        if (!file) { missing++; continue; }
        try {
          const a = await ask({ kind: "photo", name: file.name, type: photoType(file), size: file.size });
          if (!a.id || !a.url || !a.fields) throw new Error(a.error);
          await putToS3(a.url, a.fields, file, () => {});
          const r = await waitReady(a.id);
          const num = String(Object.keys(photos).length + 1).padStart(2, "0");
          photos[num] = { key: `media/${a.id}`, w: r.w, h: r.h, exif: r.exif }; nums.set(name, num);
        } catch { missing++; }
      }
      const md = n.body.replace(/^@@IMG:(.+)@@$/gm, (_, nm: string) => (nums.has(nm) ? `![](photo:${nums.get(nm)})` : ""));
      upd(id, { markdown: md.replace(/\n{3,}/g, "\n\n").trim(), photos, state: "ready", msg: missing ? t("importAdmin.photosWerentFoundAnd", { missing }) : undefined, note: n.tags.length ? t("importAdmin.tags", { v: n.tags.join(", ") }) : undefined });
    }
    setBusy(""); setVault(null);
  }

  /* ── 저장 ── */
  const ready = items.filter((x) => x.state === "ready" && x.on);
  async function save() {
    if (!ready.length) return;
    if (dest === "draft" && !cat) { setMsg({ text: t("apiAdminImport.chooseACategory"), err: true }); return; }
    setBusy("save"); setMsg(null);
    try {
      const j = await post({ action: "save", dest, category: cat, items: ready.map((x) => ({ title: x.title, markdown: x.markdown, photos: x.photos, source: x.source, siteName: x.siteName, canonical: x.from === "url" && canonical, date: x.date })) }) as { results: { title: string; slug?: string; error?: string }[] };
      ready.forEach((x, i) => { const r = j.results[i]; upd(x.id, r?.error ? { state: "fail", msg: r.error } : { state: "saved", slug: r?.slug, msg: undefined }); });
      const ok = j.results.filter((r) => !r.error).length;
      setMsg({ text: dest === "draft" ? t("importAdmin.savedAsDraftsOpen", { ok }) : t("importAdmin.addedItemsToThe", { ok }) });
    } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy("");
  }

  return (
    <div className="imp">
      <section className="imp-sec" aria-labelledby="impDest">
        <h2 id="impDest">{t("importAdmin.whereToPutThem")}</h2>
        <div className="imp-dest">
          <span className="seg" role="radiogroup" aria-label={t("importAdmin.saveTo")}>
            <label><input type="radio" name="dest" checked={dest === "draft"} onChange={() => setDest("draft")} /><span>{t("importAdmin.asDrafts")}</span></label>
            <label><input type="radio" name="dest" checked={dest === "evidence"} onChange={() => setDest("evidence")} /><span>{t("importAdmin.asAiWritingMaterial")}</span></label>
          </span>
          {dest === "draft" && <select value={cat} aria-label={t("adminMenu.category")} onChange={(e) => setCat(e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
        </div>
        <p className="hint">{dest === "draft" ? t("importAdmin.postsGoInOnly") : t("importAdmin.postsGoIntoThe")}</p>
      </section>

      <div className="imp-src">
        <section className="imp-sec" aria-labelledby="impUrl">
          <h2 id="impUrl">{t("importAdmin.webAddresses")}</h2>
          <textarea rows={4} value={urls} spellCheck={false} placeholder={"https://example.tistory.com/12\nhttps://blog.naver.com/…"} aria-label={t("importAdmin.addressesToImportOne")} onChange={(e) => setUrls(e.target.value)} />
          <label className="check"><input type="checkbox" checked={canonical} onChange={(e) => setCanonical(e.target.checked)} />{t("importAdmin.tellSearchEnginesThe")}</label>
          <small className="hint">{t("importAdmin.keepThisOnIf")}</small>
          <div className="btn-row"><button type="button" className="btn solid" disabled={!!busy || !urls.trim()} onClick={readUrls}>{busy === "url" ? t("importAdmin.reading") : t("importAdmin.read")}</button></div>
        </section>

        <section className="imp-sec" aria-labelledby="impObs">
          <h2 id="impObs">{t("importAdmin.obsidianNotes")}</h2>
          <p className="hint">{t("importAdmin.chooseAWholeVault")}</p>
          <div className="btn-row">
            <label className="btn">{t("importAdmin.chooseFolder")}<input type="file" hidden multiple {...{ webkitdirectory: "", directory: "" }} onChange={(e) => { chooseVault(e.target.files); e.target.value = ""; }} /></label>
            <label className="btn quiet">{t("mediaPanel.chooseFiles")}<input type="file" hidden multiple accept=".md,image/*,.heic" onChange={(e) => { chooseVault(e.target.files); e.target.value = ""; }} /></label>
          </div>
          {vault && vault.notes.length > 0 && (
            <div className="imp-notes">
              <div className="imp-notes-head">
                <b>{t("importAdmin.notes", { n: vault.notes.length })}</b><span className="hint">{t("importAdmin.mostRecentlyEditedFirst", { n: pick.size })}</span>
                <button type="button" className="btn quiet" onClick={() => setPick(pick.size ? new Set() : new Set(vault.notes.slice(0, 50).map((f) => f.name + f.lastModified)))}>{pick.size ? t("importAdmin.clearAll") : t("importAdmin.select50")}</button>
              </div>
              <ul>
                {vault.notes.slice(0, 300).map((f) => {
                  const k = f.name + f.lastModified;
                  return <li key={k}><label className="check"><input type="checkbox" checked={pick.has(k)} onChange={(e) => { const s = new Set(pick); if (e.target.checked) s.add(k); else s.delete(k); setPick(s); }} />{f.name.replace(/\.md$/i, "")}<span className="hint num">{new Date(f.lastModified).toLocaleDateString("ko-KR")}</span></label></li>;
                })}
              </ul>
              <div className="btn-row"><button type="button" className="btn solid" disabled={!!busy || !pick.size} onClick={readNotes}>{busy === "note" ? t("importAdmin.reading") : t("importAdmin.readNotes", { n: pick.size })}</button></div>
            </div>
          )}
        </section>
      </div>

      {items.length > 0 && (
        <section className="imp-sec" aria-labelledby="impList">
          <h2 id="impList">{t("apiAdminImport.importedPost")} <span className="hint num">{t("homeAdmin.text", { n: items.length })}</span></h2>
          <ul className="imp-items">
            {items.map((x) => (
              <li key={x.id} className={`st-${x.state}`}>
                {x.state === "ready" ? <input type="checkbox" checked={x.on} aria-label={t("importAdmin.save", { title: x.title })} onChange={(e) => upd(x.id, { on: e.target.checked })} /> : <span className="imp-dot" aria-hidden="true" />}
                <div className="imp-main">
                  {x.state === "ready" ? <input type="text" className="imp-title" value={x.title} maxLength={80} aria-label={t("admin.title")} onChange={(e) => upd(x.id, { title: e.target.value })} /> : <b>{x.title}</b>}
                  <span className="hint">
                    {x.from === "url" ? (x.siteName || (x.source ? new URL(x.source).hostname : t("importAdmin.web"))) : "Obsidian"}
                    {x.markdown && t("importAdmin.characters", { v: x.markdown.length.toLocaleString("ko-KR") })}
                    {Object.keys(x.photos).length > 0 && t("importAdmin.photos", { n: Object.keys(x.photos).length })}
                    {x.state === "read" && t("importAdmin.reading2")}{x.state === "saved" && t("importAdmin.saved")}
                  </span>
                  {x.msg && <span className={x.state === "fail" ? "err" : "hint"}>{x.msg}</span>}
                  {x.note && <span className="hint">{x.note}</span>}
                  {x.state === "ready" && x.markdown && <details><summary>{t("importAdmin.previewBody")}</summary><pre>{x.markdown.slice(0, 2000)}{x.markdown.length > 2000 ? "\n…" : ""}</pre></details>}
                </div>
                {x.state === "saved" && x.slug && <Link className="btn quiet" href={`/admin/write?slug=${x.slug}`}>{t("importAdmin.open")}</Link>}
                {x.state !== "saved" && x.state !== "read" && x.state !== "photos" && <button type="button" className="btn quiet" onClick={() => setItems((l) => l.filter((y) => y.id !== x.id))}>{t("mediaPanel.remove")}</button>}
              </li>
            ))}
          </ul>
          <div className="btn-row imp-save">
            <button type="button" className="btn solid" disabled={!!busy || !ready.length} onClick={save}>{busy === "save" ? t("common.saving") : dest === "draft" ? t("importAdmin.saveAsDrafts", { n: ready.length }) : t("importAdmin.addItems", { n: ready.length })}</button>
            {items.some((x) => x.state === "saved" || x.state === "fail") && <button type="button" className="btn quiet" onClick={() => setItems((l) => l.filter((x) => x.state !== "saved" && x.state !== "fail"))}>{t("importAdmin.clearFinished")}</button>}
          </div>
        </section>
      )}
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
    </div>
  );
}
