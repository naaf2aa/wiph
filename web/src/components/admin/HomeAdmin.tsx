"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Opt = { value: string; label: string };
type Block = { id: string; type: string; width: "full" | "half"; title?: string; n?: number; view?: "list" | "photo"; cat?: string; board?: string; area?: string };
const rid = () => Math.random().toString(16).slice(2, 10).padEnd(8, "0");
const HAS_PHOTO = ["posts", "board", "area"];

/* 관리 > 첫 화면: ① 모양(블로그 목록 / 블록 배치) ② 블록 목록(순서·폭·내용) ③ 처음 배치 채우기 */
export function HomeAdmin({ init, types, boards, cats, areas, siteType }: { init: { mode: "blog" | "blocks"; blocks: Block[] }; types: Opt[]; boards: Opt[]; cats: Opt[]; areas: Opt[]; siteType: string }) {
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
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    if (!r.ok) throw new Error(j.error ?? "저장하지 못했어요.");
    return j;
  };
  const fill = async (kind: "community" | "mixed") => {
    if (blocks.length && !confirm("지금 블록을 지우고 처음 배치로 채울까요? 저장하기 전까지는 바뀌지 않아요.")) return;
    setBusy(true); setMsg(null);
    try { const j = await post({ action: "preset", kind }); setBlocks(j.blocks); setMode("blocks"); setDirty(true); setMsg({ text: "처음 배치로 채웠어요. 고친 뒤 저장해 주세요." }); }
    catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy(false);
  };
  const save = async () => {
    setBusy(true); setMsg(null);
    try { const j = await post({ mode, blocks }); setBlocks(j.blocks); setDirty(false); setMsg({ text: mode === "blocks" ? "첫 화면을 저장했어요." : "첫 화면을 블로그 최신 글 목록으로 저장했어요." }); router.refresh(); }
    catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy(false);
  };

  return (
    <div className="home-admin">
      <section className="admin-box">
        <h2>모양</h2>
        <div className="skin-pick home-mode" role="radiogroup" aria-label="첫 화면 모양">
          {([["blog", "블로그 최신 글", "지금처럼 블로그 글 목록과 오른쪽 둘러보기."], ["blocks", "블록 배치", "게시판·블로그·공지·인기 글 같은 블록을 골라 배치."]] as const).map(([v, l, ex]) => (
            <label key={v} className={mode === v ? "on" : undefined}><input type="radio" name="hmode" checked={mode === v} onChange={() => { setMode(v); setDirty(true); }} /><b>{l}</b><span>{ex}</span></label>
          ))}
        </div>
        <div className="home-fill">
          <span className="hint">처음 배치로 채우기{siteType !== "blog" ? ` (설치할 때 고른 운영 형태: ${siteType === "community" ? "커뮤니티" : "혼합"})` : ""}</span>
          <button type="button" className="btn" disabled={busy} onClick={() => fill("community")}>커뮤니티형</button>
          <button type="button" className="btn" disabled={busy} onClick={() => fill("mixed")}>커뮤니티 + 블로그</button>
        </div>
      </section>

      {mode === "blocks" && (
        <section className="admin-box">
          <h2>블록 <small className="hint num">{blocks.length}개</small></h2>
          <p className="hint">위에서 아래로, 넓은 화면에서는 절반 블록 두 개가 한 줄에 나란히 놓여요.</p>
          {blocks.length ? (
            <ol className="hb-edit">
              {blocks.map((b, i) => (
                <li key={b.id}>
                  <div className="hb-edit-top">
                    <b>{name(b.type)}</b>
                    <span className="seg hb-w" role="radiogroup" aria-label="폭">
                      {(["full", "half"] as const).map((w) => <label key={w}><input type="radio" name={`w-${b.id}`} checked={b.width === w} onChange={() => upd(i, { width: w })} /><span>{w === "full" ? "전체" : "절반"}</span></label>)}
                    </span>
                    <span className="hb-edit-acts">
                      <button type="button" className="btn quiet" aria-label="위로" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                      <button type="button" className="btn quiet" aria-label="아래로" disabled={i === blocks.length - 1} onClick={() => move(i, 1)}>↓</button>
                      <button type="button" className="btn quiet danger-text" onClick={() => remove(i)}>빼기</button>
                    </span>
                  </div>
                  <div className="hb-edit-opts">
                    <label className="field"><span>제목</span><input type="text" value={b.title ?? ""} maxLength={30} placeholder={name(b.type)} onChange={(e) => upd(i, { title: e.target.value })} /></label>
                    {b.type === "posts" && <label className="field"><span>카테고리</span><select value={b.cat ?? ""} onChange={(e) => upd(i, { cat: e.target.value })}>{cats.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
                    {b.type === "board" && <label className="field"><span>게시판</span><select value={b.board ?? ""} onChange={(e) => upd(i, { board: e.target.value })}>{boards.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
                    {b.type === "area" && <label className="field"><span>영역</span><select value={b.area ?? ""} onChange={(e) => upd(i, { area: e.target.value })}>{areas.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
                    {b.type !== "about" && <label className="field"><span>몇 개</span><select value={String(b.n ?? 5)} onChange={(e) => upd(i, { n: Number(e.target.value) })}>{[3, 4, 5, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n}개</option>)}</select></label>}
                    {HAS_PHOTO.includes(b.type) && <label className="field"><span>보기</span><select value={b.view ?? "list"} onChange={(e) => upd(i, { view: e.target.value as "list" | "photo" })}><option value="list">목록</option><option value="photo">사진</option></select></label>}
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="hint">블록이 없어요. 아래에서 더하거나 처음 배치로 채워 주세요.</p>}
          <div className="hb-add">
            <select value={add} aria-label="더할 블록" onChange={(e) => setAdd(e.target.value)}>{types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
            <button type="button" className="btn" onClick={addBlock}>블록 더하기</button>
          </div>
        </section>
      )}

      <div className="home-save">
        <button type="button" className="btn solid" disabled={busy || !dirty} onClick={save}>{busy ? "저장하는 중…" : "저장"}</button>
        <a className="btn quiet" href="/" target="_blank" rel="noopener">첫 화면 보기</a>
        {msg && <span className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</span>}
      </div>
    </div>
  );
}
