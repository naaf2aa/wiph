"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../Icon";
import { ask, isPhoto, photoType, putToS3, waitReady } from "./MediaPanel";
import { blocks, decoratePreview, diffBlocks, dropHunk, keepHunk, markForPreview, replaceBlock, revertHunk, type Hunk } from "@/lib/draft-diff";
import { tNow, useZone, useT } from "@/i18n/client";
import { fmtShort, ymd } from "@/lib/zone";
import { rich } from "@/i18n/rich";

/* 관리 > AI로 작성.
   ① "자료 넣기"로 라이브러리 서랍을 열어 사진·글·코드·메모를 올리고 이 작업에 넣는다(쓰임: 근거 자료, 말투 참고, 고칠 원고)
   ② 말투와 요청을 적어 AI에 보낸다(⌘/Ctrl+Enter)
   ③ 초안을 검토한다: AI가 덧붙인 부분(형광)과 바뀐 문단(테두리)을 남기기·빼기·되돌리기. 문단을 누르면 근거 보기, 이 문단만 다시 쓰기
   ④ 자료·요청을 더해 고치고, 만족하면 발행. 작업은 바뀔 때마다 저장되고 발행한 글과 따로 남는다. */

type Kind = "photo" | "text" | "code" | "memo" | "post" | "reply" | "work";
type Rec = { kind: "post" | "reply" | "work"; ref: string; title: string; meta: string; at: string; n?: number; series?: string; seriesNo?: number };
type Ev = { id: string; kind: Kind; name: string; chars?: number; preview?: string; photo?: { key: string; w: number; h: number; exif?: string }; createdAt: string; usedIn?: string[] };
type Role = "fact" | "style" | "revise";
type Ref = { id: string; role: Role; num?: string };
type Style = "mine" | "pro" | "friendly" | "brief";
type Work = { id: string; title: string; style: Style; refs: Ref[]; turns: { prompt: string; at: string }[]; draft: string; prevDraft?: string; suggestedTitle?: string; keep: boolean; status: "open" | "published"; slug?: string };
type WorkRow = { id: string; title: string; status: string; slug?: string; updatedAt: string };
type Cat = { id: string; name: string };
type Source = { id: string; name: string; kind: Kind; score: number; snippet?: string };
type Pick = { el: HTMLElement; mark?: number; hunk?: number; block?: number; top: number; left: number; above: boolean };

const ROLES: Role[] = ["fact", "style", "revise"];
const STYLES: Style[] = ["mine", "pro", "friendly", "brief"];
const REC_TABS: Rec["kind"][] = ["post", "reply", "work"];
const CODE_EXT = /\.(js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|swift|c|h|cpp|cs|php|sh|sql|ya?ml|toml|json|html|css|scss|tf|ino)$/i;
const TEXT_EXT = /\.(md|markdown|txt|csv|log)$/i;
const MARK = /⟦([\s\S]*?)⟧/g;
const PART_PRESETS = ["shorter", "detail", "simpler", "rewrite"] as const;

async function api(body: Record<string, unknown>) {
  const r = await fetch("/api/admin/work", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: tNow("admin", "common.badResponse") }));
  if (!r.ok) throw new Error(j.error ?? tNow("public", "passkey.failed"));
  return j;
}
async function waitJob(job: string, cancelled: () => boolean, ms = 5 * 60_000): Promise<{ text: string; truncated?: boolean } | null> {
  const until = Date.now() + ms;
  while (!cancelled() && Date.now() < until) {
    await new Promise((ok) => setTimeout(ok, 2500));
    const s = await fetch(`/api/ai?job=${job}`).then((r) => r.json()).catch(() => ({}));
    if (s.status === "error") throw new Error(s.error);
    if (s.status === "done") return { text: s.text, truncated: s.truncated };
  }
  if (cancelled()) return null;
  throw new Error(tNow("admin", "ws.tooLong"));
}
const thumb = (key: string) => `/${key}/640.webp`;
const tidy = (s: string) => s.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

export function Workspace({ cats }: { cats: Cat[] }) {
  const tt = useT("admin");
  const z = useZone();
  const [works, setWorks] = useState<WorkRow[]>([]);
  const [lib, setLib] = useState<Ev[]>([]);
  const [ai, setAi] = useState<string | null | undefined>(undefined);
  const [snippets, setSnippets] = useState<string[]>([]);
  const [w, setW] = useState<Work | null>(null);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [view, setView] = useState<"preview" | "edit">("preview");
  const [html, setHtml] = useState("");
  const [pick, setPick] = useState<Pick | null>(null);
  const [part, setPart] = useState<{ open: boolean; text: string; busy: boolean } | null>(null);
  const [sources, setSources] = useState<Source[] | "loading" | null>(null);
  const [undo, setUndo] = useState<{ draft: string; prevDraft?: string; label: string } | null>(null);
  const [late, setLate] = useState<{ job: string; text?: string } | null>(null);
  const [showList, setShowList] = useState(true);
  const [pub, setPub] = useState<{ cat: string; slug: string; excerpt: string; status: "published" | "draft" } | null>(null);
  const [done, setDone] = useState<{ status: "published" | "draft"; dropped: number } | null>(null);
  const [menu, setMenu] = useState(false);
  const [delAsk, setDelAsk] = useState(false);
  const [delDrop, setDelDrop] = useState<"none" | "text" | "all">("none");
  // 라이브러리 서랍
  const [drawer, setDrawer] = useState(false);
  const [filter, setFilter] = useState<Kind | "all" | "unused">("all");
  const [q, setQ] = useState("");
  const [ups, setUps] = useState<{ id: string; name: string; pct: number; fail?: string }[]>([]);
  const [memo, setMemo] = useState<string | null>(null);
  const [libErr, setLibErr] = useState("");
  // 내 기록에서(지난 글·반응·지난 작업)
  const [rec, setRec] = useState<{ tab: Rec["kind"]; list: Rec[] | null; q: string; adding: string } | null>(null);
  const [selMode, setSelMode] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [selConfirm, setSelConfirm] = useState(false);

  const stop = useRef(false);
  const dirty = useRef(false);
  const fileIn = useRef<HTMLInputElement>(null);
  const previewBox = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const pubBox = useRef<HTMLDivElement>(null);
  const drawerClose = useRef<HTMLButtonElement>(null);
  const drawerOpener = useRef<HTMLElement | null>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  const evById = useMemo(() => new Map(lib.map((e) => [e.id, e])), [lib]);
  const marks = useMemo(() => (w ? [...w.draft.matchAll(MARK)].map((m) => m[1]) : []), [w]);
  // 고치기 요청으로 바뀐 문단(이전 초안과 비교). 첫 초안은 비교하지 않는다
  const hunks: Hunk[] = useMemo(() => (w?.prevDraft && w.prevDraft !== w.draft ? diffBlocks(blocks(w.prevDraft), blocks(w.draft)) : []), [w?.prevDraft, w?.draft]);
  const reviewCount = marks.length + hunks.length;
  const photosMap = useMemo(() => {
    const out: Record<string, { key: string; w: number; h: number; cap: string; exif: string; showExif: boolean }> = {};
    for (const r of w?.refs ?? []) { const e = evById.get(r.id); if (e?.photo && r.num) out[r.num] = { key: e.photo.key, w: e.photo.w, h: e.photo.h, cap: "", exif: e.photo.exif ?? "", showExif: false }; }
    return out;
  }, [w?.refs, evById]);
  const open = w?.status === "open";

  const refreshList = useCallback(async () => {
    const j = await fetch("/api/admin/work").then((r) => r.json()).catch(() => null);
    if (!j) { setErr(tt("workspace.couldntLoadTheWork")); return null; }
    setWorks(j.works); setLib(j.evidence); setAi(j.ai); setSnippets(j.prefs?.snippets ?? []);
    return j as { works: WorkRow[] };
  }, [tt]);
  useEffect(() => {
    (async () => {
      const j = await refreshList();
      const id = j?.works.find((x) => x.status === "open")?.id;
      if (id) { const k = await fetch(`/api/admin/work?id=${id}`).then((r) => r.json()).catch(() => null); if (k?.work) setW(k.work); }
    })();
    return () => { stop.current = true; };
  }, [refreshList]);

  // 바뀐 내용은 1.2초 뒤 저장. AI가 쓰는 동안에는 저장하지 않는다(결과와 엇갈리지 않게)
  const change = (f: (x: Work) => Work) => { setW((x) => (x ? f(x) : x)); dirty.current = true; };
  useEffect(() => {
    if (!w || !dirty.current || busy) return;
    const t = setTimeout(async () => {
      dirty.current = false; setSaveState("saving");
      try {
        const j = await api({ action: "save", id: w.id, title: w.title, style: w.style, refs: w.refs, draft: w.draft, prevDraft: w.prevDraft ?? "", keep: w.keep });
        setW((x) => (x && x.id === j.work.id ? { ...x, refs: j.work.refs } : x)); setSaveState("saved");
        setWorks((list) => list.map((r) => (r.id === w.id ? { ...r, title: w.title || w.suggestedTitle || tt("workspace.untitledWork"), updatedAt: new Date().toISOString() } : r)));
      } catch (e) { setSaveState("error"); setErr((e as Error).message); }
    }, 1200);
    return () => clearTimeout(t);
  }, [w, busy, tt]);

  // 초안 미리보기(저장할 때와 같은 변환). 문단·바뀐 곳·덧붙인 곳에 누를 수 있는 표시를 붙인다
  useEffect(() => {
    if (!w?.draft || view !== "preview") { setHtml(""); return; }
    const t = setTimeout(async () => {
      const j = await fetch("/api/admin/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: markForPreview(w.draft, hunks), photos: photosMap }) }).then((r) => r.json()).catch(() => null);
      if (j?.html) { setHtml(decoratePreview(j.html, { chg: tNow("admin", "diff.chg"), del: tNow("admin", "diff.del"), add: tNow("admin", "diff.add") })); closePick(false); }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w?.draft, view, photosMap, hunks]);

  // 늦게 도착하는 결과(그만 기다리기를 누른 뒤에도 서버 작업은 계속된다)
  useEffect(() => {
    if (!late || late.text !== undefined) return;
    let gone = false;
    waitJob(late.job, () => gone, 10 * 60_000).then((r) => { if (r && !gone) setLate({ job: late.job, text: r.text }); }).catch(() => { if (!gone) setLate(null); });
    return () => { gone = true; };
  }, [late]);

  // ── 작업 ──
  const resetView = () => { setErr(""); setDone(null); setPub(null); setPrompt(""); setDelAsk(false); setMenu(false); setUndo(null); setLate(null); closePick(false); setSaveState("idle"); };
  async function newWork(from?: string) {
    resetView();
    try {
      const j = await api({ action: "new", ...(from ? { from } : {}) });
      setW(j.work); setWorks((x) => [{ id: j.work.id, title: tt("workspace.untitledWork"), status: "open", updatedAt: j.work.updatedAt }, ...x]);
      if (from) { setLib((x) => x.map((e) => (j.work.refs.some((r: Ref) => r.id === e.id) ? { ...e, usedIn: [...(e.usedIn ?? []), j.work.id] } : e))); setNote(tt("workspace.createdANewWork")); }
      setTimeout(() => promptRef.current?.focus(), 50);
    } catch (e) { setErr((e as Error).message); }
  }
  async function openWork(id: string) {
    resetView(); setNote("");
    const k = await fetch(`/api/admin/work?id=${id}`).then((r) => r.json()).catch(() => null);
    if (k?.work) setW(k.work);
  }
  const onlyHere = useMemo(() => {
    if (!w) return { text: 0, photo: 0 };
    const mine = lib.filter((e) => w.refs.some((r) => r.id === e.id) && (e.usedIn ?? []).every((id) => id === w.id));
    return { text: mine.filter((e) => e.kind !== "photo").length, photo: mine.filter((e) => e.kind === "photo").length };
  }, [w, lib]);
  async function deleteWork() {
    if (!w) return;
    setBusy(true); setErr("");
    try {
      const j = await api({ action: "delete", id: w.id, drop: delDrop });
      const gone = w.title || w.suggestedTitle || tt("workspace.untitledWork"), slug = w.slug;
      setW(null); resetView(); setDelDrop("none");
      await refreshList();
      setNote(`${tt("ws.deleted", { name: gone })}${j.dropped ? tt("workspace.alsoDeletedItemsUsed", { dropped: j.dropped }) : ""}${slug ? tt("workspace.publishedPostsStayAs") : ""}`);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  const setStyle = (s: Style) => { change((x) => ({ ...x, style: s })); api({ action: "prefs", style: s }).catch(() => {}); };
  const saveSnippets = (list: string[]) => { setSnippets(list); api({ action: "prefs", snippets: list }).catch(() => setErr(tt("workspace.couldntSaveTheSaved"))); };

  // ── 라이브러리 ──
  const openDrawer = (from?: HTMLElement | null) => { drawerOpener.current = from ?? null; setDrawer(true); setLibErr(""); setTimeout(() => drawerClose.current?.focus(), 30); };
  const closeDrawer = () => { setDrawer(false); setSelMode(false); setSel(new Set()); setSelConfirm(false); drawerOpener.current?.focus(); };
  async function addFiles(list: FileList | File[]) {
    setLibErr("");
    for (const f of Array.from(list)) {
      if (isPhoto(f)) { uploadPhoto(f); continue; }
      if (!CODE_EXT.test(f.name) && !TEXT_EXT.test(f.name) && !f.type.startsWith("text/")) { setLibErr(tt("workspace.onlyPhotosTextMd", { name: f.name })); continue; }
      if (f.size > 600 * 1024) { setLibErr(tt("workspace.theFileIsToo", { name: f.name })); continue; }
      try { const j = await api({ action: "addText", kind: CODE_EXT.test(f.name) ? "code" : "text", name: f.name, text: await f.text() }); setLib((x) => [{ ...j.evidence, usedIn: [] }, ...x]); }
      catch (e) { setLibErr(`${f.name}: ${(e as Error).message}`); }
    }
  }
  async function uploadPhoto(f: File) {
    const tmp = Math.random().toString(36).slice(2);
    setUps((u) => [...u, { id: tmp, name: f.name, pct: 0 }]);
    try {
      const s = await ask({ kind: "photo", name: f.name, type: photoType(f), size: f.size });
      if (!s.id || !s.url || !s.fields) throw new Error(s.error ?? tt("mediaPanel.couldntUpload"));
      await putToS3(s.url, s.fields, f, (pct) => setUps((u) => u.map((x) => (x.id === tmp ? { ...x, pct } : x))));
      setUps((u) => u.map((x) => (x.id === tmp ? { ...x, pct: 100 } : x)));
      await waitReady(s.id);
      const j = await api({ action: "addPhoto", media: s.id, name: f.name });
      setLib((x) => [{ ...j.evidence, usedIn: [] }, ...x]);
      setUps((u) => u.filter((x) => x.id !== tmp));
    } catch (e) { setUps((u) => u.map((x) => (x.id === tmp ? { ...x, fail: (e as Error).message } : x))); }
  }
  async function openRecords() {
    if (rec) { setRec(null); return; }
    setMemo(null); setRec({ tab: "post", list: null, q: "", adding: "" });
    try { const j = await api({ action: "records", id: w?.id }); setRec((x) => (x ? { ...x, list: j.records } : x)); }
    catch (e) { setLibErr((e as Error).message); setRec(null); }
  }
  async function addRecord(r: Rec) {
    setRec((x) => (x ? { ...x, adding: `${r.kind}:${r.ref}` } : x)); setLibErr("");
    try {
      const j = await api({ action: "addRecord", kind: r.kind, ref: r.ref });
      const ev = { ...j.evidence, usedIn: [] };
      setLib((x) => [ev, ...x]);
      if (open) addRefs([ev]);
    } catch (e) { setLibErr((e as Error).message); }
    setRec((x) => (x ? { ...x, adding: "" } : x));
  }
  async function saveMemo() {
    if (!memo?.trim()) return;
    try { const j = await api({ action: "addText", kind: "memo", text: memo }); const ev = { ...j.evidence, usedIn: [] }; setLib((x) => [ev, ...x]); setMemo(null); if (open) addRefs([ev]); }
    catch (e) { setLibErr((e as Error).message); }
  }
  async function removeEv(e: Ev) {
    const n = e.usedIn?.length ?? 0;
    const where = e.kind === "photo" ? tt("workspace.itsRemovedOnlyFrom") : tt("workspace.itsSavedContentIs");
    if (!confirm(`${tt("ws.confirmDelete", { name: e.name })} ${where}${n ? tt("workspace.itsAlsoRemovedFrom", { n }) : ""}`)) return;
    try { await api({ action: "removeEvidence", eid: e.id }); setLib((x) => x.filter((y) => y.id !== e.id)); change((x) => ({ ...x, refs: x.refs.filter((r) => r.id !== e.id) })); }
    catch (er) { setLibErr((er as Error).message); }
  }
  async function removeSelected() {
    try {
      await api({ action: "removeEvidence", eids: [...sel] });
      setLib((x) => x.filter((y) => !sel.has(y.id)));
      change((x) => ({ ...x, refs: x.refs.filter((r) => !sel.has(r.id)) }));
      setSel(new Set()); setSelMode(false); setSelConfirm(false);
    } catch (e) { setLibErr((e as Error).message); }
  }
  // 라이브러리의 '쓰는 작업' 표시를 화면에서 바로 맞춘다(저장은 작업 저장과 함께)
  const markUse = (ids: string[], on: boolean) => { if (!w) return; const s = new Set(ids); setLib((x) => x.map((e) => (!s.has(e.id) ? e : { ...e, usedIn: on ? [...new Set([...(e.usedIn ?? []), w.id])] : (e.usedIn ?? []).filter((id) => id !== w.id) }))); };
  const addRefs = (evs: Ev[]) => {
    change((x) => ({ ...x, refs: [...x.refs, ...evs.filter((e) => !x.refs.some((r) => r.id === e.id)).map((e) => ({ id: e.id, role: "fact" as Role }))] }));
    markUse(evs.map((e) => e.id), true);
  };
  const removeRef = (id: string) => { change((x) => ({ ...x, refs: x.refs.filter((y) => y.id !== id) })); markUse([id], false); };

  // ── AI: 초안 만들기·고치기 ──
  async function run() {
    if (!w || busy || !open) return;
    setBusy(true); setErr(""); setNote(""); stop.current = false; closePick(false);
    try {
      dirty.current = false;
      const j = await api({ action: "run", id: w.id, prompt, title: w.title, style: w.style, refs: w.refs, draft: w.draft, prevDraft: w.prevDraft ?? "", keep: w.keep });
      setW((x) => (x ? { ...x, refs: j.work.refs, turns: j.work.turns } : x)); setPrompt("");
      const r = await waitJob(j.job, () => stop.current);
      if (r === null) { setLate({ job: j.job }); setNote(tt("workspace.stoppedWaitingYoullBe")); }
      else {
        const k = await fetch(`/api/admin/work?id=${w.id}`).then((x) => x.json());
        setW(k.work); setView("preview"); setUndo(null); setShowList(true);
        if (r.truncated) setNote(tt("workspace.theResultWasLong"));
      }
    } catch (e) { setErr((e as Error).message || tt("polish.couldntGetTheAi")); }
    setBusy(false);
  }
  const takeLate = () => { if (!late?.text) return; const text = late.text; change((x) => ({ ...x, prevDraft: x.draft, draft: text })); setLate(null); setNote(""); };

  // ── 검토: 남기기 / 빼기 / 되돌리기. 결정 하나는 바로 되돌릴 수 있다 ──
  const remember = (label: string) => { if (w) setUndo({ draft: w.draft, prevDraft: w.prevDraft, label }); };
  const doUndo = () => { if (!undo) return; const u = undo; change((x) => ({ ...x, draft: u.draft, prevDraft: u.prevDraft })); setUndo(null); };
  const resolveMark = (i: number, keep: boolean) => {
    remember(keep ? tt("workspace.keepTheAddedPart") : tt("workspace.removeTheAddedPart"));
    change((x) => {
      let n = -1, picked = "";
      const draft = tidy(x.draft.replace(MARK, (all, inner: string) => { if (++n !== i) return all; picked = all; return keep ? inner : ""; }));
      // 이전 초안에도 같은 표시가 있으면 같이 정해서 '바뀐 곳'으로 잘못 잡히지 않게 한다
      const prev = x.prevDraft && picked ? tidy(x.prevDraft.replace(picked, keep ? picked.slice(1, -1) : "")) : x.prevDraft;
      return { ...x, draft, prevDraft: prev };
    });
    closePick(true);
  };
  const resolveAllMarks = (keep: boolean) => {
    remember(keep ? tt("workspace.keepAllAddedParts") : tt("workspace.removeAllAddedParts"));
    change((x) => ({ ...x, draft: tidy(x.draft.replace(MARK, (_a, inner: string) => (keep ? inner : ""))), prevDraft: x.prevDraft ? tidy(x.prevDraft.replace(MARK, (_a, inner: string) => (keep ? inner : ""))) : x.prevDraft }));
  };
  const OPS = { keep: keepHunk, revert: revertHunk, drop: dropHunk };
  const OP_LABEL = { keep: tt("workspace.keepTheChangedParagraph"), revert: tt("workspace.revertTheChangedParagraph"), drop: tt("workspace.removeTheChangedParagraph") };
  const resolveHunk = (k: number, op: keyof typeof OPS) => {
    const h = hunks[k]; if (!h) return;
    remember(OP_LABEL[op]);
    change((x) => { const r = OPS[op](x.prevDraft ?? "", x.draft, h); return { ...x, prevDraft: r.prev, draft: r.draft }; });
    closePick(true);
  };
  const resolveAllHunks = (keep: boolean) => { remember(keep ? tt("workspace.keepAllChanges") : tt("workspace.revertAllChanges")); change((x) => (keep ? { ...x, prevDraft: x.draft } : { ...x, draft: x.prevDraft ?? x.draft })); };

  // 미리보기에서 누른 곳: 덧붙인 부분 > 바뀐 문단 > 문단. 내용을 가리지 않게 위쪽에(자리가 없으면 아래) 띄운다
  function closePick(returnFocus: boolean) {
    const el = pick?.el;
    setPick(null); setPart(null); setSources(null);
    if (returnFocus && el?.isConnected) el.focus({ preventScroll: true });
  }
  const pickAt = (el: HTMLElement) => {
    const box = previewBox.current; if (!box) return;
    const markEl = el.closest<HTMLElement>("[data-m]"), chg = el.closest<HTMLElement>(".ai-chg, .ai-del");
    // 바뀐 문단 전체를 고르면(J·K 이동) 그 안의 첫 문단을 기준으로 근거 보기·다시 쓰기를 한다
    const blk = el.closest<HTMLElement>("[data-b]") ?? chg?.querySelector<HTMLElement>("[data-b]") ?? null;
    const anchor = markEl ?? blk ?? chg ?? el;
    const r = anchor.getBoundingClientRect(), b = box.getBoundingClientRect();
    const above = r.top > 260;
    setPart(null); setSources(null);
    setPick({
      el: anchor, mark: markEl ? Number(markEl.dataset.m) : undefined, hunk: chg ? Number(chg.dataset.h) : undefined, block: blk ? Number(blk.dataset.b) : undefined,
      top: above ? r.top - b.top - 8 : r.bottom - b.top + 8, left: Math.max(0, Math.min(r.left - b.left, b.width - 320)), above,
    });
  };
  const onPreviewClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest(".ws-pick-pop") || t.closest("a, .zoom")) return;
    const el = t.closest<HTMLElement>("[data-m], .ai-chg, .ai-del, [data-b]");
    if (!el) { closePick(false); return; }
    pickAt(t);
  };
  useEffect(() => { if (pick) popRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true }); }, [pick]);
  // 검토할 곳을 문서 순서로 돈다(이전·다음, J/K)
  const reviewEls = () => [...(previewBox.current?.querySelectorAll<HTMLElement>("[data-m], .ai-chg, .ai-del") ?? [])];
  const [cursor, setCursor] = useState(-1);
  const go = (dir: 1 | -1) => {
    const els = reviewEls(); if (!els.length) return;
    const n = (cursor + dir + els.length) % els.length;
    setCursor(n);
    els[n].scrollIntoView({ block: "center", behavior: "smooth" });
    setTimeout(() => pickAt(els[n]), 280);
  };
  useEffect(() => { setCursor(-1); }, [html]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if (drawer) closeDrawer(); else if (pick) closePick(true); else if (menu) setMenu(false); return; }
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey || drawer || !w?.draft || view !== "preview") return;
      if (e.key === "j" || e.key === "J") { e.preventDefault(); go(1); }
      if (e.key === "k" || e.key === "K") { e.preventDefault(); go(-1); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  // 근거 보기: 이 문단과 겹치는 내용이 있는 자료(AI를 부르지 않는다)
  async function showSources() {
    if (!w || pick?.block === undefined) return;
    setPart(null); setSources("loading");
    try { const j = await api({ action: "sources", id: w.id, text: blocks(w.draft)[pick.block] ?? "" }); setSources(j.sources); }
    catch (e) { setSources(null); setErr((e as Error).message); }
  }
  // 이 문단만 다시 쓰기: 결과는 그 문단 자리에 들어가고, 바뀐 곳으로 표시돼 되돌릴 수 있다
  async function rewritePart(instruction: string) {
    if (!w || pick?.block === undefined || !part) return;
    const bi = pick.block, original = blocks(w.draft)[bi] ?? "";
    setPart({ ...part, busy: true }); setErr("");
    try {
      const j = await api({ action: "part", id: w.id, text: original, prompt: instruction });
      const r = await waitJob(j.job, () => false);
      if (r) {
        remember(tt("workspace.rewriteParagraph"));
        change((x) => { const cur = blocks(x.draft); const idx = cur[bi] === original ? bi : cur.indexOf(original); return idx < 0 ? x : { ...x, ...replaceBlock(x.draft, idx, r.text) }; });
        closePick(false);
      }
    } catch (e) { setErr((e as Error).message); setPart((p) => (p ? { ...p, busy: false } : p)); }
  }

  // ── 발행 ──
  function openPublish() {
    if (!w) return;
    const first = w.draft.split(/\n{2,}/).find((p) => p.trim() && !/^(#|!\[|```|>|-|\d+\.)/.test(p.trim())) ?? "";
    setPub({ cat: cats[0]?.id ?? "", slug: `${ymd(z)}-${Math.random().toString(36).slice(2, 6)}`, excerpt: first.replace(/[*_`[\]]/g, "").replace(/\s+/g, " ").slice(0, 120), status: "published" });
    requestAnimationFrame(() => requestAnimationFrame(() => { pubBox.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); pubBox.current?.querySelector("select")?.focus({ preventScroll: true }); }));
  }
  async function publish() {
    if (!w || !pub) return;
    setBusy(true); setErr("");
    try {
      const title = w.title.trim() || w.suggestedTitle || "";
      if (!title) throw new Error(tt("workspace.pleaseSetATitle"));
      // 글에는 초안에 실제로 들어간 사진만 붙인다(글·코드·메모 자료는 글에 붙지 않는다)
      const used = Object.fromEntries(Object.entries(photosMap).filter(([n]) => w.draft.includes(`photo:${n})`)));
      const cover = Object.values(used)[0];
      const r = await fetch("/api/admin/posts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ isNew: true, slug: pub.slug, title, category: pub.cat, excerpt: pub.excerpt, body: w.draft, status: pub.status, photos: used, cover: cover ? { key: cover.key, w: cover.w, h: cover.h } : undefined, files: [] }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? tt("workspace.couldntPublish"));
      dirty.current = false;
      await api({ action: "save", id: w.id, keep: w.keep });
      const k = await api({ action: "published", id: w.id, slug: pub.slug });
      setW({ ...w, status: "published", slug: pub.slug, title }); setDone({ status: pub.status, dropped: k.dropped ?? 0 }); setPub(null);
      await refreshList();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  const inWork = new Set(w?.refs.map((r) => r.id));
  const shown = lib.filter((e) => (filter === "all" || (filter === "unused" ? !(e.usedIn ?? []).length : e.kind === filter)) && (!q.trim() || `${e.name} ${e.preview ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())));
  const unusedCount = lib.filter((e) => !(e.usedIn ?? []).length).length;
  const pickBlockText = w && pick?.block !== undefined ? blocks(w.draft)[pick.block] ?? "" : "";
  const curStyle: Style = STYLES.includes(w?.style as Style) ? (w!.style as Style) : STYLES[0];

  return (
    <div className="ws">
      <div className="ws-top">
        <select className="ws-pick" value={w?.id ?? ""} onChange={(e) => openWork(e.target.value)} aria-label={tt("workspace.chooseAWork")}>
          {!w && <option value="">{tt("workspace.chooseAWork2")}</option>}
          {works.map((x) => <option key={x.id} value={x.id}>{x.status === "published" ? tt("workspace.published") : ""}{x.title} · {fmtShort(x.updatedAt, z)}</option>)}
        </select>
        <button type="button" className="btn solid" onClick={() => newWork()}>{tt("workspace.newWork")}</button>
        <button type="button" className="btn" onClick={(e) => openDrawer(e.currentTarget)}>{tt("workspace.library")} <span className="num ws-count">{lib.length}</span></button>
        {w && (
          <div className="ws-menu">
            <button type="button" className="btn quiet ws-more" aria-expanded={menu} aria-haspopup="true" aria-label={tt("workspace.workMenu")} onClick={() => setMenu(!menu)}>⋯</button>
            {menu && (
              <div className="ws-menu-pop" role="menu">
                <button type="button" role="menuitem" onClick={() => { setMenu(false); newWork(w.id); }}>{tt("workspace.newWorkWithThe")}</button>
                <button type="button" role="menuitem" className="danger-text" onClick={() => { setMenu(false); setDelAsk(true); }}>{tt("workspace.deleteWork")}</button>
              </div>
            )}
          </div>
        )}
        <span className="ws-status hint" role="status" aria-live="polite">
          {saveState === "saving" ? tt("workspace.saving") : saveState === "saved" ? tt("workspace.saved") : saveState === "error" ? <span className="err">{tt("workspace.couldntSave")}</span> : ""}
          {ai ? <span className="ws-ai">{ai}</span> : null}
        </span>
      </div>
      <p className="hint ws-rule">{tt("workspace.worksAndPublishedPosts")}</p>
      {delAsk && w && (
        <div className="ws-confirm" role="group" aria-labelledby="wsDelT">
          <p id="wsDelT"><b>&lsquo;{w.title || w.suggestedTitle || tt("workspace.untitledWork")}{tt("workspace.deleteThisWork")}</b></p>
          <p className="hint">{tt("workspace.itsMaterialListRequest")} {w.slug ? tt("workspace.publishedPostsStay") : tt("workspace.unpublishedDraftsDisappearToo")}</p>
          {onlyHere.text + onlyHere.photo > 0 && (
            <fieldset className="ws-radio">
              <legend>{tt("workspace.materialUsedOnlyIn")}</legend>
              <label className="check"><input type="radio" name="wsdrop" checked={delDrop === "none"} onChange={() => setDelDrop("none")} />{tt("workspace.keepInTheLibrary")}</label>
              {onlyHere.text > 0 && <label className="check"><input type="radio" name="wsdrop" checked={delDrop === "text"} onChange={() => setDelDrop("text")} />{tt("workspace.deleteTextCodeAnd", { text: onlyHere.text })}</label>}
              {onlyHere.photo > 0 && <label className="check"><input type="radio" name="wsdrop" checked={delDrop === "all"} onChange={() => setDelDrop("all")} />{onlyHere.text > 0 ? tt("workspace.deleteTextCodeAnd2", { text: onlyHere.text }) : ""}{tt("apiAdminWork.photo")} {onlyHere.photo}{tt("workspace.fromTheLibraryToo")}</label>}
            </fieldset>
          )}
          <div className="btn-row">
            <button type="button" className="btn danger" disabled={busy} onClick={deleteWork}>{busy ? <><span className="ws-spin" aria-hidden="true" />{tt("workspace.deleting")}</> : tt("workspace.deleteWork2")}</button>
            <button type="button" className="btn quiet" onClick={() => { setDelAsk(false); setDelDrop("none"); }}>{tt("menuAdmin.cancel")}</button>
          </div>
        </div>
      )}
      {err && <p className="err" role="alert">{err}</p>}
      {note && <p className="hint ws-note" role="status">{note}</p>}
      {late?.text !== undefined && (
        <div className="ws-late" role="status">
          <span>{tt("workspace.theAiDraftYou")}</span>
          <span className="btn-row"><button type="button" className="btn solid" onClick={takeLate}>{tt("workspace.useThisDraft")}</button><button type="button" className="btn quiet" onClick={() => { setLate(null); setNote(""); dirty.current = true; setW((x) => (x ? { ...x } : x)); }}>{tt("polish.discard")}</button></span>
        </div>
      )}

      {ai === undefined ? (
        <div className="ws-skel ws-skel-page" role="status" aria-label={tt("workspace.loading")}><i /><i /><i style={{ width: "40%" }} /></div>
      ) : !w ? (
        <div className="ws-empty">
          <p><b>{tt("workspace.fromNotesToYour")}</b></p>
          <p className="hint">{tt("workspace.collectPhotosTextCode")}</p>
          {ai ? <button type="button" className="btn solid" onClick={() => newWork()}>{tt("workspace.startANewWork")}</button> : (
            <span className="btn-row"><Link className="btn solid" href="/me#ai">{tt("workspace.connectAi")}</Link><button type="button" className="btn quiet" onClick={() => newWork()}>{tt("workspace.justCollectMaterialFirst")}</button></span>
          )}
          {!ai && <p className="hint">{tt("workspace.aiNeedsYourOwn")}</p>}
        </div>
      ) : (
        <div className="ws-grid">
          <div className="ws-left">
            <section className="ws-panel" aria-labelledby="wsEv">
              <div className="ws-panel-head">
                <h2 id="wsEv">{tt("apiAdminWork.material")} <span className="num hint">{w.refs.length}</span></h2>
                {open && <button type="button" className="btn ws-add-ev" onClick={(e) => openDrawer(e.currentTarget)}><Icon name="up" />{tt("workspace.addMaterial")}</button>}
              </div>
              {w.refs.length === 0 ? <p className="hint">{tt("workspace.openTheLibraryWith")}</p> : (
                <ul className="ws-refs">
                  {w.refs.map((r) => {
                    const e = evById.get(r.id); if (!e) return null;
                    return (
                      <li key={r.id}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {e.photo ? <img src={thumb(e.photo.key)} alt="" width={48} height={48} /> : <span className={`ws-kind k-${e.kind}`} aria-hidden="true">{tt(`ws.kind.${e.kind}`)}</span>}
                        <div className="ws-ref-t"><b>{e.name}</b>{e.preview && <small>{e.preview.slice(0, 80)}</small>}</div>
                        {e.kind !== "photo" ? (
                          <select value={r.role} aria-label={tt("workspace.howIsUsed", { name: e.name })} disabled={!open} onChange={(ev) => change((x) => ({ ...x, refs: x.refs.map((y) => (y.id === r.id ? { ...y, role: ev.target.value as Role } : y)) }))}>
                            {ROLES.map((k) => <option key={k} value={k}>{tt(`ws.role.${k}`)}</option>)}
                          </select>
                        ) : <span className="ws-role-fixed">{tt("workspace.photo", { num: r.num })}</span>}
                        {open && <button type="button" className="ws-x" aria-label={tt("workspace.remove", { name: e.name })} onClick={() => removeRef(r.id)}><Icon name="x" /></button>}
                      </li>
                    );
                  })}
                </ul>
              )}
              {w.refs.some((r) => evById.get(r.id)?.kind !== "photo") && <p className="hint ws-roles">{tt("workspace.evidenceIsTheBasis")}</p>}
            </section>

            <section className="ws-panel" aria-labelledby="wsAsk">
              <h2 id="wsAsk">{w.draft ? tt("workspace.whatToFix") : tt("workspace.request")}</h2>
              <div className="seg ws-tone" role="radiogroup" aria-label={tt("workspace.tone")}>
                {STYLES.map((k) => <label key={k}><input type="radio" name="wsstyle" checked={w.style === k} disabled={!open} onChange={() => setStyle(k)} /><span>{tt(`ws.style.${k}.name`)}</span></label>)}
              </div>
              <p className="hint ws-tone-hint">{tt("workspace.newWorksStartWith", { v: tt(`ws.style.${curStyle}.desc`) })}</p>
              {w.turns.length > 0 && (
                <details className="ws-turns">
                  <summary>{tt("workspace.pastRequests", { n: w.turns.length })}</summary>
                  <ol>{w.turns.map((t, i) => <li key={i}><button type="button" className="ws-linkish" disabled={!open} onClick={() => { setPrompt(t.prompt); promptRef.current?.focus(); }}>{t.prompt}</button></li>)}</ol>
                </details>
              )}
              <textarea ref={promptRef} rows={4} maxLength={4000} value={prompt} onChange={(e) => setPrompt(e.target.value)} disabled={!open} aria-label={w.draft ? tt("workspace.howToReviseThe") : tt("workspace.whatToWrite")}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (ai) run(); } }}
                placeholder={w.draft ? tt("workspace.eGMakeThe") : tt("workspace.eGUsingThese")} />
              {(snippets.length > 0 || prompt.trim()) && open && (
                <div className="ws-snips" aria-label={tt("workspace.savedRequests")}>
                  {snippets.map((s) => (
                    <span key={s} className="ws-snip"><button type="button" title={s} onClick={() => { setPrompt((p) => (p.trim() ? `${p.trim()}\n${s}` : s)); promptRef.current?.focus(); }}>{s.length > 24 ? `${s.slice(0, 24)}…` : s}</button><button type="button" className="ws-snip-x" aria-label={tt("workspace.removeFromSavedRequests", { s })} onClick={() => saveSnippets(snippets.filter((x) => x !== s))}><Icon name="x" /></button></span>
                  ))}
                  {prompt.trim() && !snippets.includes(prompt.trim()) && snippets.length < 12 && <button type="button" className="ws-snip-add" onClick={() => saveSnippets([...snippets, prompt.trim()])}>{tt("workspace.saveThisRequest")}</button>}
                </div>
              )}
              <div className="btn-row ws-run">
                <button type="button" className="btn solid" disabled={busy || !ai || !open} onClick={run}>{busy ? <><span className="ws-spin" aria-hidden="true" />{w.draft ? tt("workspace.revising") : tt("workspace.writing")}</> : w.draft ? tt("workspace.reviseDraft") : tt("workspace.createDraft")}</button>
                {busy && <button type="button" className="btn quiet" onClick={() => { stop.current = true; }}>{tt("aiPanel.stopWaiting")}</button>}
                {!busy && ai && open && <span className="hint ws-kbd"><kbd>⌘</kbd>+<kbd>Enter</kbd></span>}
              </div>
              {!ai && <p className="hint">{rich(tt("workspace.noAiConnectionAdd"), { link: <Link href="/me#ai">{tt("aiPanel.myAccountAiConnection")}</Link> })}</p>}
            </section>
          </div>

          <section className="ws-panel ws-draft" aria-labelledby="wsDraft">
            <div className="ws-draft-head">
              <h2 id="wsDraft">{tt("aiPanel.mode.draft")}</h2>
              {w.draft && (
                <div className="seg-btns ws-view" role="group" aria-label={tt("workspace.draftView")}>
                  <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")}>{tt("tSkinAdmin.preview")}</button>
                  <button type="button" aria-pressed={view === "edit"} disabled={!open} onClick={() => setView("edit")}>{tt("workspace.editDirectly")}</button>
                </div>
              )}
            </div>
            <label className="field"><span>{tt("admin.title")}</span>
              <input type="text" value={w.title} maxLength={120} disabled={!open} placeholder={w.suggestedTitle ? tt("workspace.aiSuggestion", { suggestedTitle: w.suggestedTitle }) : tt("workspace.titleIfEmptyThe")} onChange={(e) => change((x) => ({ ...x, title: e.target.value }))} />
            </label>
            {w.suggestedTitle && !w.title && open && <button type="button" className="btn quiet ws-sugg" onClick={() => change((x) => ({ ...x, title: x.suggestedTitle ?? "" }))}>{tt("workspace.useSuggestedTitle")}</button>}

            {!w.draft ? (busy ? (
              <div className="ws-skel" role="status" aria-label={tt("workspace.aiIsReadingYour")}>
                <p className="ws-skel-t"><span className="ws-spin" aria-hidden="true" />{tt("workspace.aiIsReadingYour2")}</p>
                <i style={{ width: "62%" }} /><i /><i /><i style={{ width: "84%" }} /><i className="ws-skel-img" /><i /><i style={{ width: "70%" }} />
              </div>
            ) : <p className="hint ws-wait">{tt("workspace.addMaterialWriteA")}</p>) : (
              <>
                {open && (reviewCount > 0 || undo) && (
                  <div className="ws-review" role="region" aria-label={tt("workspace.toReview")}>
                    <div className="ws-review-bar">
                      {reviewCount > 0 ? <b>{tt("workspace.toReview2", { reviewCount })}</b> : <b>{tt("workspace.reviewDone")}</b>}
                      {reviewCount > 0 && view === "preview" && (
                        <span className="btn-row">
                          <button type="button" className="btn quiet" onClick={() => go(-1)} aria-label={tt("workspace.previousToReviewK")}><Icon name="up" /></button>
                          <span className="num hint">{cursor >= 0 ? `${cursor + 1} / ${reviewCount}` : `– / ${reviewCount}`}</span>
                          <button type="button" className="btn quiet" onClick={() => go(1)} aria-label={tt("workspace.nextToReviewJ")}><Icon name="down" /></button>
                        </span>
                      )}
                      {undo && <button type="button" className="btn quiet ws-undo" onClick={doUndo}>{tt("workspace.undo", { label: undo.label })}</button>}
                      {reviewCount > 0 && <button type="button" className="ws-linkish" aria-expanded={showList} onClick={() => setShowList(!showList)}>{showList ? tt("workspace.collapseList") : tt("workspace.showList")}</button>}
                    </div>
                    {reviewCount > 0 && <p className="hint">{tt("workspace.highlightsAreContentAi")}</p>}
                    {showList && reviewCount > 0 && (
                      <div className="ws-review-list">
                        {marks.length > 0 && (
                          <>
                            <ul>{marks.map((m, i) => (
                              <li key={i}><span className="ws-tag add">{tt("workspace.added")}</span><span className="ws-review-t">{m.length > 140 ? `${m.slice(0, 140)}…` : m}</span>
                                <span className="btn-row"><button type="button" className="btn quiet" onClick={() => resolveMark(i, true)}>{tt("workspace.keep")}</button><button type="button" className="btn quiet danger-text" onClick={() => resolveMark(i, false)}>{tt("mediaPanel.remove")}</button></span>
                              </li>))}
                            </ul>
                            <div className="btn-row"><button type="button" className="btn quiet" onClick={() => resolveAllMarks(true)}>{tt("workspace.keepAllAddedParts")}</button><button type="button" className="btn quiet" onClick={() => resolveAllMarks(false)}>{tt("workspace.removeAll")}</button></div>
                          </>
                        )}
                        {hunks.length > 0 && (
                          <div className="btn-row ws-chg-row"><span className="ws-tag chg">{tt("workspace.changedParagraphs", { n: hunks.length })}</span><button type="button" className="btn quiet" onClick={() => resolveAllHunks(true)}>{tt("workspace.keepAll")}</button><button type="button" className="btn quiet" onClick={() => resolveAllHunks(false)}>{tt("workspace.revertAll")}</button></div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {view === "edit"
                  ? <textarea className="ws-edit" rows={24} value={w.draft} onChange={(e) => change((x) => ({ ...x, draft: e.target.value }))} aria-label={tt("workspace.draftMarkdown")} />
                  : (
                    <div className={`ws-preview-box${busy ? " is-busy" : ""}${open ? " can-pick" : ""}`} ref={previewBox} onClick={open ? onPreviewClick : undefined}
                      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && open && (e.target as HTMLElement).matches("[data-m], .ai-chg, .ai-del")) { e.preventDefault(); pickAt(e.target as HTMLElement); } }}>
                      <div className="prose ws-preview" dangerouslySetInnerHTML={{ __html: html }} />
                      {pick && (
                        <div className={`ws-pick-pop${pick.above ? " above" : ""}`} ref={popRef} role="group" aria-label={tt("workspace.pickThisPart")} style={{ top: pick.top, left: pick.left }}>
                          <div className="ws-pop-row">
                            {pick.mark !== undefined ? (
                              <>
                                <span className="ws-pop-l">{tt("workspace.partAddedByAi")}</span>
                                <button type="button" onClick={() => resolveMark(pick.mark!, true)}>{tt("workspace.keep")}</button>
                                <button type="button" className="danger-text" onClick={() => resolveMark(pick.mark!, false)}>{tt("mediaPanel.remove")}</button>
                              </>
                            ) : pick.hunk !== undefined && hunks[pick.hunk]?.newLen === 0 ? (
                              <>
                                <span className="ws-pop-l">{tt("workspace.paragraphRemovedByAi")}</span>
                                <button type="button" onClick={() => resolveHunk(pick.hunk!, "revert")}>{tt("workspace.restore")}</button>
                                <button type="button" onClick={() => resolveHunk(pick.hunk!, "keep")}>{tt("workspace.leaveRemoved")}</button>
                              </>
                            ) : pick.hunk !== undefined ? (
                              <>
                                <span className="ws-pop-l">{tt("workspace.changedParagraph")}</span>
                                <button type="button" onClick={() => resolveHunk(pick.hunk!, "keep")}>{tt("workspace.keep")}</button>
                                {(hunks[pick.hunk]?.oldLen ?? 0) > 0 && <button type="button" onClick={() => resolveHunk(pick.hunk!, "revert")}>{tt("backupAdmin.restore")}</button>}
                                <button type="button" className="danger-text" onClick={() => resolveHunk(pick.hunk!, "drop")}>{tt("mediaPanel.remove")}</button>
                              </>
                            ) : <span className="ws-pop-l">{tt("workspace.thisParagraph")}</span>}
                            <button type="button" className="ws-pick-x" aria-label={tt("aiPanel.close")} onClick={() => closePick(true)}><Icon name="x" /></button>
                          </div>
                          {pick.block !== undefined && (
                            <div className="ws-pop-row ws-pop-sub">
                              <button type="button" aria-pressed={sources !== null} onClick={showSources}>{tt("workspace.showEvidence")}</button>
                              <button type="button" aria-pressed={!!part?.open} onClick={() => { setSources(null); setPart(part?.open ? null : { open: true, text: "", busy: false }); }}>{tt("workspace.rewriteJustThisParagraph")}</button>
                            </div>
                          )}
                          {sources === "loading" && <p className="ws-pop-note"><span className="ws-spin" aria-hidden="true" />{tt("workspace.searchingTheMaterial")}</p>}
                          {Array.isArray(sources) && (
                            sources.length ? (
                              <ul className="ws-sources">{sources.map((s) => (
                                <li key={s.id}><b>{s.name}</b> <span className="num">{s.kind === "photo" ? tt("workspace.photosInThisParagraph") : tt("workspace.overlap", { v: Math.round(s.score * 100) })}</span>{s.snippet && <q>{s.snippet}</q>}</li>
                              ))}</ul>
                            ) : <p className="ws-pop-note">{tt("workspace.foundNothingSimilarIn")}</p>
                          )}
                          {part?.open && (
                            <form className="ws-part" onSubmit={(e) => { e.preventDefault(); if (part.text.trim()) rewritePart(part.text.trim()); }}>
                              <div className="ws-part-presets">{PART_PRESETS.map((p) => <button key={p} type="button" disabled={part.busy} onClick={() => rewritePart(tt(`ws.part.${p}`))}>{tt(`ws.part.${p}`)}</button>)}</div>
                              <input type="text" value={part.text} maxLength={500} disabled={part.busy} placeholder={tt("workspace.writeHowToChange")} aria-label={tt("workspace.howToChangeThis")} onChange={(e) => setPart({ ...part, text: e.target.value })} />
                              {part.busy && <p className="ws-pop-note"><span className="ws-spin" aria-hidden="true" />{tt("workspace.rewritingThisParagraph")}</p>}
                            </form>
                          )}
                          {pickBlockText && part?.open && !part.busy && <p className="ws-pop-note">{tt("workspace.theRewrittenParagraphIs")}</p>}
                        </div>
                      )}
                      {busy && <div className="ws-busy" role="status"><span className="ws-spin" aria-hidden="true" />{tt("workspace.aiIsRevising")}</div>}
                    </div>
                  )}
                <div className="ws-actions">
                  {done || w.status === "published" ? (
                    <div className="ws-success" role="status">
                      <p className="ws-success-t"><b>{done?.status === "draft" ? tt("workspace.savedAsADraft") : tt("workspace.published2")}</b> &lsquo;{w.title || w.suggestedTitle}&rsquo;</p>
                      <div className="btn-row">
                        {w.slug && <Link className="btn solid" href={`/posts/${w.slug}`}>{tt("peopleAdmin.viewPost")}</Link>}
                        <button type="button" className="btn" onClick={() => newWork(w.id)}>{tt("workspace.newWorkWithThe")}</button>
                        <button type="button" className="btn quiet" onClick={() => newWork()}>{tt("workspace.newWork")}</button>
                      </div>
                      <p className="hint">{done?.dropped ? tt("workspace.deletedTextItemsUsed", { dropped: done.dropped }) : ""}{tt("workspace.thisWorkStaysAs")} <Link href={w.slug ? `/admin/write?slug=${w.slug}` : "/admin"}>{tt("workspace.writingScreen")}</Link>{tt("workspace.text")}</p>
                    </div>
                  ) : pub ? (
                    <div className="ws-pub" ref={pubBox}>
                      <label className="field"><span>{tt("adminMenu.category")}</span><select value={pub.cat} onChange={(e) => setPub({ ...pub, cat: e.target.value })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                      <label className="field"><span>{tt("adminPages.address")}</span><input type="text" value={pub.slug} onChange={(e) => setPub({ ...pub, slug: e.target.value.toLowerCase() })} /><small className="hint">/posts/{tt("workspace.lowercaseLettersNumbersHyphens", { slug: pub.slug })}</small></label>
                      <label className="field"><span>{tt("workspace.summary")}</span><input type="text" value={pub.excerpt} maxLength={200} onChange={(e) => setPub({ ...pub, excerpt: e.target.value })} /></label>
                      <div className="seg" role="radiogroup" aria-label={tt("workspace.visibility")}>
                        <label><input type="radio" name="wspub" checked={pub.status === "published"} onChange={() => setPub({ ...pub, status: "published" })} /><span>{tt("workspace.publishNow")}</span></label>
                        <label><input type="radio" name="wspub" checked={pub.status === "draft"} onChange={() => setPub({ ...pub, status: "draft" })} /><span>{tt("workspace.saveAsDraft")}</span></label>
                      </div>
                      <label className="check"><input type="checkbox" checked={w.keep} onChange={(e) => change((x) => ({ ...x, keep: e.target.checked }))} />{tt("workspace.keepMaterialKeepText")}</label>
                      <p className="hint">{tt("workspace.onlyPhotosInThe")}</p>
                      <div className="btn-row"><button type="button" className="btn solid" disabled={busy || !pub.cat} onClick={publish}>{busy ? <><span className="ws-spin" aria-hidden="true" />{tt("subscribersAdmin.sending")}</> : pub.status === "draft" ? tt("workspace.saveAsDraft") : tt("postState.published")}</button><button type="button" className="btn quiet" onClick={() => setPub(null)}>{tt("menuAdmin.cancel")}</button></div>
                    </div>
                  ) : (
                    <div className="btn-row">
                      {w.prevDraft && w.prevDraft !== w.draft && <button type="button" className="btn quiet" onClick={() => { remember(tt("workspace.backToThePrevious")); change((x) => ({ ...x, draft: x.prevDraft ?? x.draft, prevDraft: x.draft })); }}>{tt("workspace.backToThePrevious")}</button>}
                      <button type="button" className={`btn solid${marks.length ? " is-locked" : ""}`} disabled={busy || marks.length > 0} onClick={openPublish}>{tt("workspace.publish")}</button>
                      {marks.length > 0 && <span className="hint">{tt("workspace.decideThePartsAi", { n: marks.length })}</span>}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {drawer && <div className="ws-scrim" onClick={closeDrawer} aria-hidden="true" />}
      <aside className="ws-drawer" role="dialog" aria-modal="true" aria-labelledby="wsLib" hidden={!drawer}
        onDragOver={(e) => { e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }}>
        <div className="ws-lib-head">
          <h2 id="wsLib">{tt("workspace.library")} <span className="num hint">{lib.length}</span></h2>
          <button type="button" className="ws-x" ref={drawerClose} aria-label={tt("workspace.closeLibrary")} onClick={closeDrawer}><Icon name="x" /></button>
        </div>
        <div className="ws-add">
          <button type="button" className="btn solid" onClick={() => fileIn.current?.click()}><Icon name="up" />{tt("workspace.upload")}</button>
          <button type="button" className="btn" aria-expanded={memo !== null} onClick={() => { setRec(null); setMemo(memo === null ? "" : null); }}><Icon name="pen" />{tt("workspace.writeMemo")}</button>
          <button type="button" className="btn" aria-expanded={!!rec} onClick={openRecords}>{tt("workspace.fromMyRecords")}</button>
          {lib.length > 0 && <button type="button" className="btn quiet" aria-pressed={selMode} onClick={() => { setSelMode(!selMode); setSel(new Set()); setSelConfirm(false); }}>{selMode ? tt("workspace.doneSelecting") : tt("workspace.selectSeveral")}</button>}
          <input ref={fileIn} type="file" multiple hidden accept="image/*,.heic,.heif,.md,.markdown,.txt,.csv,.log,.js,.mjs,.ts,.tsx,.jsx,.py,.rb,.go,.rs,.java,.kt,.swift,.c,.h,.cpp,.cs,.php,.sh,.sql,.yml,.yaml,.toml,.json,.html,.css,.scss,.tf,.ino" onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
        </div>
        <p className="hint ws-lib-note">{tt("workspace.uploadOrDragPhotos")}</p>
        {libErr && <p className="err" role="alert">{libErr}</p>}
        {memo !== null && (
          <div className="ws-memo">
            <textarea rows={5} value={memo} maxLength={20000} autoFocus placeholder={tt("workspace.writeWhateverComesTo")} aria-label={tt("workspace.memo")} onChange={(e) => setMemo(e.target.value)} />
            <div className="btn-row"><button type="button" className="btn solid" disabled={!memo.trim()} onClick={saveMemo}>{open ? tt("workspace.saveAndAddTo") : tt("common.save")}</button><button type="button" className="btn quiet" onClick={() => setMemo(null)}>{tt("menuAdmin.cancel")}</button></div>
          </div>
        )}
        {rec && (
          <div className="ws-rec" role="group" aria-label={tt("workspace.importFromMyRecords")}>
            <span className="seg" role="radiogroup" aria-label={tt("workspace.recordType")}>
              {REC_TABS.map((k) => <label key={k}><input type="radio" name="rectab" checked={rec.tab === k} onChange={() => setRec({ ...rec, tab: k, q: "" })} /><span>{tt(`ws.rec.${k}.name`)}{rec.list ? ` ${rec.list.filter((x) => x.kind === k).length}` : ""}</span></label>)}
            </span>
            <p className="hint">{tt(`ws.rec.${rec.tab}.desc`)}{tt("workspace.theContentAtThe")}{open ? tt("workspace.addingItAlsoPuts") : ""}</p>
            <input type="search" value={rec.q} placeholder={tt("workspace.searchByTitle")} aria-label={tt("workspace.findRecords")} onChange={(e) => setRec({ ...rec, q: e.target.value })} />
            {rec.tab === "post" && rec.list && (() => {
              // 연재: 지난 화를 한꺼번에 자료로(1화부터 순서대로)
              const groups = new Map<string, Rec[]>();
              for (const x of rec.list) if (x.kind === "post" && x.series) groups.set(x.series, [...(groups.get(x.series) ?? []), x]);
              return groups.size ? (
                <div className="ws-rec-series">
                  {[...groups.entries()].map(([name, l]) => (
                    <button key={name} type="button" className="btn quiet" disabled={!!rec.adding} onClick={async () => { for (const x of [...l].sort((a, b) => (a.seriesNo ?? 1) - (b.seriesNo ?? 1))) await addRecord(x); }}>
                      {tt("workspace.addAllPartsOf", { name, n: l.length })}</button>
                  ))}
                </div>
              ) : null;
            })()}
            {!rec.list ? <p className="hint ws-rec-load">{tt("domainAdmin.loading")}</p> : (() => {
              const rows = rec.list.filter((x) => x.kind === rec.tab && (!rec.q.trim() || x.title.toLowerCase().includes(rec.q.trim().toLowerCase())));
              const taken = new Set(lib.map((e) => e.name));
              return rows.length ? (
                <ul className="ws-rec-list">
                  {rows.slice(0, 60).map((x) => {
                    const id = `${x.kind}:${x.ref}`, name = `${tt(`ws.kind.${x.kind}`)} · ${x.title}`;
                    return (
                      <li key={id}>
                        <span className="ws-rec-t"><b>{x.title}</b><span className="hint">{x.meta}</span></span>
                        {taken.has(name) && <span className="hint">{tt("workspace.inTheLibrary")}</span>}
                        <button type="button" className="btn quiet" disabled={rec.adding === id} onClick={() => addRecord(x)}>{rec.adding === id ? tt("workspace.adding") : taken.has(name) ? tt("workspace.addAgain") : tt("richEditor.insert")}</button>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="hint">{rec.tab === "reply" ? tt("workspace.noPostsWithComments") : rec.tab === "work" ? tt("workspace.noOtherWorks") : tt("workspace.noPosts")}</p>;
            })()}
          </div>
        )}
        {ups.length > 0 && <ul className="ws-ups">{ups.map((u) => <li key={u.id}>{u.name} · {u.fail ? <span className="err">{u.fail}</span> : u.pct < 100 ? `${u.pct}%` : tt("mediaPanel.convertingForTheWeb")}{u.fail && <button type="button" className="btn quiet" onClick={() => setUps((x) => x.filter((y) => y.id !== u.id))}>{tt("aiPanel.close")}</button>}</li>)}</ul>}
        <div className="ws-lib-tools">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tt("workspace.searchByNameOr")} aria-label={tt("workspace.findMaterial")} />
          <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label={tt("workspace.materialType")}>
            <option value="all">{tt("workspace.all", { n: lib.length })}</option>
            {(["photo", "text", "code", "memo", "post", "reply", "work"] as const).filter((k) => k === "photo" || k === "text" || lib.some((e) => e.kind === k)).map((k) => <option key={k} value={k}>{tt(`ws.kind.${k}`)} {lib.filter((e) => e.kind === k).length}</option>)}
            <option value="unused">{tt("workspace.unused", { unusedCount })}</option>
          </select>
        </div>
        {selMode && (
          <div className="ws-selbar" role="group" aria-label={tt("workspace.selected")}>
            <span><b className="num">{sel.size}</b>{tt("workspace.selected2")}</span>
            <button type="button" className="btn quiet" onClick={() => setSel(new Set(lib.filter((e) => !(e.usedIn ?? []).length).map((e) => e.id)))}>{tt("workspace.allUnused")}</button>
            {open && <button type="button" className="btn" disabled={!sel.size} onClick={() => { addRefs(lib.filter((e) => sel.has(e.id))); setSel(new Set()); setSelMode(false); }}>{tt("workspace.addSelected")}</button>}
            {selConfirm ? (
              <span className="btn-row"><span className="hint">{tt("workspace.deleteItemsTheyreRemoved", { n: sel.size })}</span><button type="button" className="btn danger" onClick={removeSelected}>{tt("menuAdmin.delete2")}</button><button type="button" className="btn quiet" onClick={() => setSelConfirm(false)}>{tt("menuAdmin.cancel")}</button></span>
            ) : <button type="button" className="btn quiet danger-text" disabled={!sel.size} onClick={() => setSelConfirm(true)}>{tt("workspace.deleteSelected")}</button>}
          </div>
        )}
        {shown.length === 0 ? <p className="hint">{q || filter !== "all" ? tt("workspace.noMatchingMaterial") : tt("workspace.noMaterialYetStart")}</p> : (
          <ul className="ws-cards">
            {shown.map((e) => {
              const used = (e.usedIn ?? []).length;
              return (
                <li key={e.id} className={`${inWork.has(e.id) ? "in" : ""}${sel.has(e.id) ? " sel" : ""}`}>
                  {selMode && <label className="ws-card-sel"><input type="checkbox" checked={sel.has(e.id)} aria-label={tt("workspace.select", { name: e.name })} onChange={(ev) => setSel((x) => { const n = new Set(x); if (ev.target.checked) n.add(e.id); else n.delete(e.id); return n; })} /></label>}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {e.photo ? <img src={thumb(e.photo.key)} alt="" loading="lazy" width={e.photo.w} height={e.photo.h} /> : <div className="ws-card-t"><p>{e.preview}</p></div>}
                  <div className="ws-card-meta"><span className={`ws-kind k-${e.kind}`}>{tt(`ws.kind.${e.kind}`)}</span><span className={used ? "" : "none"}>{used ? tt("workspace.works", { used }) : tt("workspace.unused2")}{e.photo ? "" : tt("importAdmin.characters", { v: (e.chars ?? 0).toLocaleString() })}</span></div>
                  <div className="ws-card-f">
                    <span className="ws-card-n" title={e.name}>{e.name}</span>
                    {!selMode && (
                      <span className="ws-card-acts">
                        {open && (inWork.has(e.id) ? <span className="ws-in">{tt("workspace.added2")}</span> : <button type="button" className="btn quiet" onClick={() => addRefs([e])}>{tt("richEditor.insert")}</button>)}
                        <button type="button" className="ws-x" aria-label={tt("workspace.delete", { name: e.name })} onClick={() => removeEv(e)}><Icon name="x" /></button>
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </div>
  );
}
