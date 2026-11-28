"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/i18n/client";

type Opt = { value: string; label: string };
type Block = { id: string; type: string; width: "full" | "half"; title?: string; n?: number; view?: "list" | "photo"; cat?: string; board?: string; area?: string };
const rid = () => Math.random().toString(16).slice(2, 10).padEnd(8, "0");
const HAS_PHOTO = ["posts", "board", "area"];

/* 관리 > 첫 화면: ① 모양(블로그 목록 / 블록 배치) ② 블록 목록(순서·폭·내용) ③ 처음 배치 채우기 */
export function HomeAdmin({ init, types, boards, cats, areas, siteType }: { init: { mode: "blog" | "blocks"; blocks: Block[] }; types: Opt[]; boards: Opt[]; cats: Opt[]; areas: Opt[]; siteType: string }) {
  const tt = useT("admin");
  const router = useRouter();
  const [mode, setMode] = useState(init.mode);
  const [blocks, setBlocks] = useState<Block[]>(init.blocks);
  const [add, setAdd] = useState(types[0]?.value ?? "posts");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [dirty, setDirty] = useState(false);
  const name = (t: string) => types.find((x) => x.value === t)?.label ?? t;
  const upd = (i: number, f: Partial<Block>) => { setBlocks(blocks.map((b, j) => (j === i ? { ...b, ...f } : b))); setDirty(true); };
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= blocks.length) return; const n = [...blocks]; [n[i], n[j]] = [n[j], n[i]]; setBlocks(n); setDirty(true); };
  const remove = (i: number) => { setBlocks(blocks.filter((_, j) => j !== i)); setDirty(true); };
  const addBlock = () => { setBlocks([...blocks, { id: rid(), type: add, width: add === "notice" || add === "about" ? "full" : "half", n: 5, ...(add === "board" ? { board: boards[0]?.value ?? "" } : {}), ...(add === "area" ? { area: "" } : {}), ...(add === "posts" ? { cat: "" } : {}) }]); setDirty(true); };
  const post = async (body: Record<string, unknown>) => {
    const r = await fetch("/api/admin/home", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: tt("common.badResponse") }));
    if (!r.ok) throw new Error(j.error ?? tt("common.saveFail"));
    return j;
  };
  const fill = async (kind: "community" | "mixed") => {
    if (blocks.length && !confirm(tt("homeAdmin.clearTheCurrentBlocks"))) return;
    setBusy(true); setMsg(null);
    try { const j = await post({ action: "preset", kind }); setBlocks(j.blocks); setMode("blocks"); setDirty(true); setMsg({ text: tt("homeAdmin.filledInTheStarting") }); }
    catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy(false);
  };
  const save = async () => {
    setBusy(true); setMsg(null);
    try { const j = await post({ mode, blocks }); setBlocks(j.blocks); setDirty(false); setMsg({ text: mode === "blocks" ? tt("homeAdmin.savedTheHomeScreen") : tt("homeAdmin.savedTheHomeScreen2") }); router.refresh(); }
    catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy(false);
  };

  return (
    <div className="home-admin">
      <section className="admin-box">
        <h2>{tt("homeAdmin.layout")}</h2>
        <div className="skin-pick home-mode" role="radiogroup" aria-label={tt("homeAdmin.homeScreenLayout")}>
          {([["blog", tt("homeAdmin.latestBlogPosts"), tt("homeAdmin.theBlogPostList")], ["blocks", tt("homeAdmin.blockLayout"), tt("homeAdmin.pickAndArrangeBlocks")]] as const).map(([v, l, ex]) => (
            <label key={v} className={mode === v ? "on" : undefined}><input type="radio" name="hmode" checked={mode === v} onChange={() => { setMode(v); setDirty(true); }} /><b>{l}</b><span>{ex}</span></label>
          ))}
        </div>
        <div className="home-fill">
          <span className="hint">{tt("homeAdmin.fillInTheStarting")}{siteType !== "blog" ? ` ${tt("homeAdmin.installedType", { type: siteType === "community" ? tt("siteType.community") : tt("siteType.mixed") })}` : ""}</span>
          <button type="button" className="btn" disabled={busy} onClick={() => fill("community")}>{tt("homeAdmin.community")}</button>
          <button type="button" className="btn" disabled={busy} onClick={() => fill("mixed")}>{tt("homeAdmin.communityBlog")}</button>
        </div>
      </section>

      {mode === "blocks" && (
        <section className="admin-box">
          <h2>{tt("homeAdmin.blocks")} <small className="hint num">{tt("homeAdmin.text", { n: blocks.length })}</small></h2>
          <p className="hint">{tt("homeAdmin.topToBottomOn")}</p>
          {blocks.length ? (
            <ol className="hb-edit">
              {blocks.map((b, i) => (
                <li key={b.id}>
                  <div className="hb-edit-top">
                    <b>{name(b.type)}</b>
                    <span className="seg hb-w" role="radiogroup" aria-label={tt("homeAdmin.width")}>
                      {(["full", "half"] as const).map((w) => <label key={w}><input type="radio" name={`w-${b.id}`} checked={b.width === w} onChange={() => upd(i, { width: w })} /><span>{w === "full" ? tt("adminHome.full") : tt("homeAdmin.half")}</span></label>)}
                    </span>
                    <span className="hb-edit-acts">
                      <button type="button" className="btn quiet" aria-label={tt("homeAdmin.up")} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                      <button type="button" className="btn quiet" aria-label={tt("homeAdmin.down")} disabled={i === blocks.length - 1} onClick={() => move(i, 1)}>↓</button>
                      <button type="button" className="btn quiet danger-text" onClick={() => remove(i)}>{tt("mediaPanel.remove")}</button>
                    </span>
                  </div>
                  <div className="hb-edit-opts">
                    <label className="field"><span>{tt("admin.title")}</span><input type="text" value={b.title ?? ""} maxLength={30} placeholder={name(b.type)} onChange={(e) => upd(i, { title: e.target.value })} /></label>
                    {b.type === "posts" && <label className="field"><span>{tt("adminMenu.category")}</span><select value={b.cat ?? ""} onChange={(e) => upd(i, { cat: e.target.value })}>{cats.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
                    {b.type === "board" && <label className="field"><span>{tt("adminBoards.boards")}</span><select value={b.board ?? ""} onChange={(e) => upd(i, { board: e.target.value })}>{boards.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
                    {b.type === "area" && <label className="field"><span>{tt("homeAdmin.area")}</span><select value={b.area ?? ""} onChange={(e) => upd(i, { area: e.target.value })}>{areas.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
                    {b.type !== "about" && <label className="field"><span>{tt("homeAdmin.howMany")}</span><select value={String(b.n ?? 5)} onChange={(e) => upd(i, { n: Number(e.target.value) })}>{[3, 4, 5, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{tt("homeAdmin.text", { n })}</option>)}</select></label>}
                    {HAS_PHOTO.includes(b.type) && <label className="field"><span>{tt("admin.view")}</span><select value={b.view ?? "list"} onChange={(e) => upd(i, { view: e.target.value as "list" | "photo" })}><option value="list">{tt("homeAdmin.list")}</option><option value="photo">{tt("apiAdminWork.photo")}</option></select></label>}
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="hint">{tt("homeAdmin.noBlocksAddSome")}</p>}
          <div className="hb-add">
            <select value={add} aria-label={tt("homeAdmin.blockToAdd")} onChange={(e) => setAdd(e.target.value)}>{types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
            <button type="button" className="btn" onClick={addBlock}>{tt("homeAdmin.addBlock")}</button>
          </div>
        </section>
      )}

      <div className="home-save">
        <button type="button" className="btn solid" disabled={busy || !dirty} onClick={save}>{busy ? tt("common.saving") : tt("common.save")}</button>
        <a className="btn quiet" href="/" target="_blank" rel="noopener">{tt("homeAdmin.viewHomeScreen")}</a>
        {msg && <span className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</span>}
      </div>
    </div>
  );
}
