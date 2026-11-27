"use client";

import Link from "next/link";
import { useState } from "react";
import { ask, photoType, putToS3, waitReady, type EPhoto } from "./MediaPanel";
import { parseNote } from "@/lib/obsidian";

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
  const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
  if (!r.ok) throw new Error(j.error ?? "가져오지 못했어요.");
  return j;
}
let seq = 0;
const nid = () => `i${++seq}`;

export function ImportAdmin({ categories }: { categories: { id: string; name: string }[] }) {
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
    if (!list.length) { setMsg({ text: "http로 시작하는 주소를 한 줄에 하나씩 넣어 주세요.", err: true }); return; }
    setBusy("url"); setMsg(null);
    for (const u of list) {
      const id = nid();
      setItems((l) => [...l, { id, from: "url", title: u, markdown: "", photos: {}, source: u, state: "read", on: true }]);
      try {
        const j = await post({ action: "url", url: u }) as { title: string; markdown: string; source: string; siteName?: string; published?: string; photos: { num: string; id: string }[]; skipped: number };
        upd(id, { title: j.title, markdown: j.markdown, source: j.source, siteName: j.siteName, date: j.published, state: j.photos.length ? "photos" : "ready", msg: j.photos.length ? `사진 ${j.photos.length}장 바꾸는 중…` : undefined, note: j.skipped ? `옮기지 못한 사진 ${j.skipped}장(GIF·SVG·너무 작은 그림 등)은 빠졌어요.` : undefined });
        if (j.photos.length) {
          const photos: Record<string, EPhoto> = {};
          let missing = 0;
          await Promise.all(j.photos.map(async (p) => {
            try { const r = await waitReady(p.id); photos[p.num] = { key: `media/${p.id}`, w: r.w, h: r.h, exif: r.exif }; } catch { missing++; }
          }));
          const md = missing ? j.markdown.replace(/^!\[\]\(photo:(\d+)\)$/gm, (m, n: string) => (photos[n] ? m : "")) : j.markdown;
          upd(id, { photos, markdown: md, state: "ready", msg: missing ? `사진 ${missing}장은 바꾸지 못해 뺐어요.` : undefined });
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
    setMsg(notes.length ? null : { text: "고른 곳에 노트(.md)가 없어요.", err: true });
  }
  async function readNotes() {
    if (!vault) return;
    const chosen = vault.notes.filter((f) => pick.has(f.name + f.lastModified)).slice(0, 50);
    if (!chosen.length) { setMsg({ text: "가져올 노트를 골라 주세요.", err: true }); return; }
    setBusy("note"); setMsg(null);
    for (const f of chosen) {
      const id = nid();
      const n = parseNote(f.name, await f.text());
      setItems((l) => [...l, { id, from: "note", title: n.title, markdown: "", photos: {}, date: n.date, state: n.images.length ? "photos" : "ready", on: true, msg: n.images.length ? `사진 ${n.images.length}장 올리는 중…` : undefined }]);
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
      upd(id, { markdown: md.replace(/\n{3,}/g, "\n\n").trim(), photos, state: "ready", msg: missing ? `찾지 못한 사진 ${missing}장은 뺐어요(첨부 파일 폴더까지 함께 골라 주세요).` : undefined, note: n.tags.length ? `태그: ${n.tags.join(", ")}` : undefined });
    }
    setBusy(""); setVault(null);
  }

  /* ── 저장 ── */
  const ready = items.filter((x) => x.state === "ready" && x.on);
  async function save() {
    if (!ready.length) return;
    if (dest === "draft" && !cat) { setMsg({ text: "넣을 카테고리를 골라 주세요.", err: true }); return; }
    setBusy("save"); setMsg(null);
    try {
      const j = await post({ action: "save", dest, category: cat, items: ready.map((x) => ({ title: x.title, markdown: x.markdown, photos: x.photos, source: x.source, siteName: x.siteName, canonical: x.from === "url" && canonical, date: x.date })) }) as { results: { title: string; slug?: string; error?: string }[] };
      ready.forEach((x, i) => { const r = j.results[i]; upd(x.id, r?.error ? { state: "fail", msg: r.error } : { state: "saved", slug: r?.slug, msg: undefined }); });
      const ok = j.results.filter((r) => !r.error).length;
      setMsg({ text: dest === "draft" ? `임시 글 ${ok}개로 저장했어요. 아래에서 열어 고친 뒤 발행해 주세요.` : `자료 ${ok}개를 라이브러리에 넣었어요. AI로 작성에서 쓸 수 있어요.` });
    } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy("");
  }

  return (
    <div className="imp">
      <section className="imp-sec" aria-labelledby="impDest">
        <h2 id="impDest">어디에 넣을까요</h2>
        <div className="imp-dest">
          <span className="seg" role="radiogroup" aria-label="저장할 곳">
            <label><input type="radio" name="dest" checked={dest === "draft"} onChange={() => setDest("draft")} /><span>임시 글로</span></label>
            <label><input type="radio" name="dest" checked={dest === "evidence"} onChange={() => setDest("evidence")} /><span>AI 작성 자료로</span></label>
          </span>
          {dest === "draft" && <select value={cat} aria-label="카테고리" onChange={(e) => setCat(e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
        </div>
        <p className="hint">{dest === "draft" ? "글은 임시 글로만 들어가요. 글 목록에서 열어 확인하고 발행해요. Obsidian 노트의 날짜(date, created)가 있으면 그 날짜로 둬요." : "글은 '글' 자료, 사진은 사진 자료로 라이브러리에 들어가요. 여러 글을 엮어 새 글을 쓸 때 좋아요."}</p>
      </section>

      <div className="imp-src">
        <section className="imp-sec" aria-labelledby="impUrl">
          <h2 id="impUrl">웹 주소</h2>
          <textarea rows={4} value={urls} spellCheck={false} placeholder={"https://example.tistory.com/12\nhttps://blog.naver.com/…"} aria-label="가져올 주소, 한 줄에 하나" onChange={(e) => setUrls(e.target.value)} />
          <label className="check"><input type="checkbox" checked={canonical} onChange={(e) => setCanonical(e.target.checked)} />원문 주소를 검색엔진에 대표 주소로 알리기</label>
          <small className="hint">원래 글을 그대로 둘 거라면 켜 두세요(같은 글이 두 곳에 있어도 검색 점수가 나뉘지 않아요). 옛 블로그를 닫고 옮겨 오는 거라면 끄세요. 티스토리, 네이버 블로그, 워드프레스, 브런치, Medium 등 로그인 없이 보이는 글이면 돼요. 한 번에 10개까지.</small>
          <div className="btn-row"><button type="button" className="btn solid" disabled={!!busy || !urls.trim()} onClick={readUrls}>{busy === "url" ? "읽는 중…" : "읽어 오기"}</button></div>
        </section>

        <section className="imp-sec" aria-labelledby="impObs">
          <h2 id="impObs">Obsidian 노트</h2>
          <p className="hint">볼트 폴더를 통째로 고르거나, 노트(.md)와 사진을 함께 골라요. 사진은 노트에 넣은 것만 올려요. [[링크]]는 글자로, ![[그림]]은 사진으로 바꿔요.</p>
          <div className="btn-row">
            <label className="btn">폴더 고르기<input type="file" hidden multiple {...{ webkitdirectory: "", directory: "" }} onChange={(e) => { chooseVault(e.target.files); e.target.value = ""; }} /></label>
            <label className="btn quiet">파일 고르기<input type="file" hidden multiple accept=".md,image/*,.heic" onChange={(e) => { chooseVault(e.target.files); e.target.value = ""; }} /></label>
          </div>
          {vault && vault.notes.length > 0 && (
            <div className="imp-notes">
              <div className="imp-notes-head">
                <b>노트 {vault.notes.length}개</b><span className="hint">최근에 고친 순 · {pick.size}개 고름 · 한 번에 50개까지</span>
                <button type="button" className="btn quiet" onClick={() => setPick(pick.size ? new Set() : new Set(vault.notes.slice(0, 50).map((f) => f.name + f.lastModified)))}>{pick.size ? "모두 풀기" : "50개 고르기"}</button>
              </div>
              <ul>
                {vault.notes.slice(0, 300).map((f) => {
                  const k = f.name + f.lastModified;
                  return <li key={k}><label className="check"><input type="checkbox" checked={pick.has(k)} onChange={(e) => { const s = new Set(pick); if (e.target.checked) s.add(k); else s.delete(k); setPick(s); }} />{f.name.replace(/\.md$/i, "")}<span className="hint num">{new Date(f.lastModified).toLocaleDateString("ko-KR")}</span></label></li>;
                })}
              </ul>
              <div className="btn-row"><button type="button" className="btn solid" disabled={!!busy || !pick.size} onClick={readNotes}>{busy === "note" ? "읽는 중…" : `노트 ${pick.size}개 읽기`}</button></div>
            </div>
          )}
        </section>
      </div>

      {items.length > 0 && (
        <section className="imp-sec" aria-labelledby="impList">
          <h2 id="impList">가져온 글 <span className="hint num">{items.length}개</span></h2>
          <ul className="imp-items">
            {items.map((x) => (
              <li key={x.id} className={`st-${x.state}`}>
                {x.state === "ready" ? <input type="checkbox" checked={x.on} aria-label={`${x.title} 저장하기`} onChange={(e) => upd(x.id, { on: e.target.checked })} /> : <span className="imp-dot" aria-hidden="true" />}
                <div className="imp-main">
                  {x.state === "ready" ? <input type="text" className="imp-title" value={x.title} maxLength={80} aria-label="제목" onChange={(e) => upd(x.id, { title: e.target.value })} /> : <b>{x.title}</b>}
                  <span className="hint">
                    {x.from === "url" ? (x.siteName || (x.source ? new URL(x.source).hostname : "웹")) : "Obsidian"}
                    {x.markdown && ` · ${x.markdown.length.toLocaleString("ko-KR")}자`}
                    {Object.keys(x.photos).length > 0 && ` · 사진 ${Object.keys(x.photos).length}장`}
                    {x.state === "read" && " · 읽는 중…"}{x.state === "saved" && " · 저장함"}
                  </span>
                  {x.msg && <span className={x.state === "fail" ? "err" : "hint"}>{x.msg}</span>}
                  {x.note && <span className="hint">{x.note}</span>}
                  {x.state === "ready" && x.markdown && <details><summary>본문 미리 보기</summary><pre>{x.markdown.slice(0, 2000)}{x.markdown.length > 2000 ? "\n…" : ""}</pre></details>}
                </div>
                {x.state === "saved" && x.slug && <Link className="btn quiet" href={`/admin/write?slug=${x.slug}`}>열기</Link>}
                {x.state !== "saved" && x.state !== "read" && x.state !== "photos" && <button type="button" className="btn quiet" onClick={() => setItems((l) => l.filter((y) => y.id !== x.id))}>빼기</button>}
              </li>
            ))}
          </ul>
          <div className="btn-row imp-save">
            <button type="button" className="btn solid" disabled={!!busy || !ready.length} onClick={save}>{busy === "save" ? "저장하는 중…" : dest === "draft" ? `임시 글 ${ready.length}개로 저장` : `자료 ${ready.length}개 넣기`}</button>
            {items.some((x) => x.state === "saved" || x.state === "fail") && <button type="button" className="btn quiet" onClick={() => setItems((l) => l.filter((x) => x.state !== "saved" && x.state !== "fail"))}>끝난 것 치우기</button>}
          </div>
        </section>
      )}
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
    </div>
  );
}
