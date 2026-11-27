"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../Icon";
import { ask, isPhoto, photoType, putToS3, waitReady } from "./MediaPanel";
import { blocks, decoratePreview, diffBlocks, dropHunk, keepHunk, markForPreview, replaceBlock, revertHunk, type Hunk } from "@/lib/draft-diff";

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

const ROLES: [Role, string][] = [["fact", "근거 자료"], ["style", "말투 참고"], ["revise", "고칠 원고"]];
const STYLES: [Style, string, string][] = [
  ["mine", "내 말투 그대로", "자료에 쓴 표현과 어투를 살리고 문장만 정리해요."],
  ["pro", "전문적인", "용어를 정확히, 군더더기 없이 논리적으로 써요."],
  ["friendly", "친근한", "독자에게 말을 건네듯 쉽게 풀어 써요."],
  ["brief", "간결한", "문장을 짧게, 핵심만 남겨요."],
];
const KIND_NAME: Record<Kind, string> = { photo: "사진", text: "글", code: "코드", memo: "메모", post: "지난 글", reply: "반응", work: "지난 작업" };
const REC_TABS: [Rec["kind"], string, string][] = [["post", "지난 글", "내가 쓴 블로그 글(임시 글 포함)"], ["reply", "반응", "글에 달린 댓글. 닉네임은 가려서 보내요"], ["work", "지난 작업", "지우지 않은 작업의 초안"]];
const CODE_EXT = /\.(js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|swift|c|h|cpp|cs|php|sh|sql|ya?ml|toml|json|html|css|scss|tf|ino)$/i;
const TEXT_EXT = /\.(md|markdown|txt|csv|log)$/i;
const MARK = /⟦([\s\S]*?)⟧/g;
const PART_PRESETS = ["더 짧게", "더 자세히", "더 쉽게", "다시 써 줘"];

async function api(body: Record<string, unknown>) {
  const r = await fetch("/api/admin/work", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
  if (!r.ok) throw new Error(j.error ?? "요청을 처리하지 못했어요.");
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
  throw new Error("시간이 너무 오래 걸려요. 자료나 요청을 줄여 다시 해 주세요.");
}
const thumb = (key: string) => `/${key}/640.webp`;
const tidy = (s: string) => s.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const shortDate = (iso: string) => { const k = new Date(Date.parse(iso) + 9 * 3600000); return Number.isNaN(k.getTime()) ? "" : `${k.getUTCMonth() + 1}/${k.getUTCDate()}`; };
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

export function Workspace({ cats }: { cats: Cat[] }) {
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
    if (!j) { setErr("작업 목록을 불러오지 못했어요."); return null; }
    setWorks(j.works); setLib(j.evidence); setAi(j.ai); setSnippets(j.prefs?.snippets ?? []);
    return j as { works: WorkRow[] };
  }, []);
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
        setWorks((list) => list.map((r) => (r.id === w.id ? { ...r, title: w.title || w.suggestedTitle || "제목 없는 작업", updatedAt: new Date().toISOString() } : r)));
      } catch (e) { setSaveState("error"); setErr((e as Error).message); }
    }, 1200);
    return () => clearTimeout(t);
  }, [w, busy]);

  // 초안 미리보기(저장할 때와 같은 변환). 문단·바뀐 곳·덧붙인 곳에 누를 수 있는 표시를 붙인다
  useEffect(() => {
    if (!w?.draft || view !== "preview") { setHtml(""); return; }
    const t = setTimeout(async () => {
      const j = await fetch("/api/admin/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: markForPreview(w.draft, hunks), photos: photosMap }) }).then((r) => r.json()).catch(() => null);
      if (j?.html) { setHtml(decoratePreview(j.html)); closePick(false); }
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
      setW(j.work); setWorks((x) => [{ id: j.work.id, title: "제목 없는 작업", status: "open", updatedAt: j.work.updatedAt }, ...x]);
      if (from) { setLib((x) => x.map((e) => (j.work.refs.some((r: Ref) => r.id === e.id) ? { ...e, usedIn: [...(e.usedIn ?? []), j.work.id] } : e))); setNote("같은 자료와 말투로 새 작업을 만들었어요."); }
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
      const gone = w.title || w.suggestedTitle || "제목 없는 작업", slug = w.slug;
      setW(null); resetView(); setDelDrop("none");
      await refreshList();
      setNote(`'${gone}' 작업을 지웠어요.${j.dropped ? ` 이 작업에만 쓴 자료 ${j.dropped}개도 지웠어요.` : ""}${slug ? " 발행한 글은 그대로 있어요." : ""}`);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  const setStyle = (s: Style) => { change((x) => ({ ...x, style: s })); api({ action: "prefs", style: s }).catch(() => {}); };
  const saveSnippets = (list: string[]) => { setSnippets(list); api({ action: "prefs", snippets: list }).catch(() => setErr("자주 쓰는 요청을 저장하지 못했어요.")); };

  // ── 라이브러리 ──
  const openDrawer = (from?: HTMLElement | null) => { drawerOpener.current = from ?? null; setDrawer(true); setLibErr(""); setTimeout(() => drawerClose.current?.focus(), 30); };
  const closeDrawer = () => { setDrawer(false); setSelMode(false); setSel(new Set()); setSelConfirm(false); drawerOpener.current?.focus(); };
  async function addFiles(list: FileList | File[]) {
    setLibErr("");
    for (const f of Array.from(list)) {
      if (isPhoto(f)) { uploadPhoto(f); continue; }
      if (!CODE_EXT.test(f.name) && !TEXT_EXT.test(f.name) && !f.type.startsWith("text/")) { setLibErr(`${f.name}: 사진, 글(.md·.txt), 코드 파일만 넣을 수 있어요.`); continue; }
      if (f.size > 600 * 1024) { setLibErr(`${f.name}: 파일이 너무 커요(600KB까지). 나눠서 넣어 주세요.`); continue; }
      try { const j = await api({ action: "addText", kind: CODE_EXT.test(f.name) ? "code" : "text", name: f.name, text: await f.text() }); setLib((x) => [{ ...j.evidence, usedIn: [] }, ...x]); }
      catch (e) { setLibErr(`${f.name}: ${(e as Error).message}`); }
    }
  }
  async function uploadPhoto(f: File) {
    const tmp = Math.random().toString(36).slice(2);
    setUps((u) => [...u, { id: tmp, name: f.name, pct: 0 }]);
    try {
      const s = await ask({ kind: "photo", name: f.name, type: photoType(f), size: f.size });
      if (!s.id || !s.url || !s.fields) throw new Error(s.error ?? "올리지 못했어요.");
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
    const where = e.kind === "photo" ? "라이브러리에서만 빠지고, 글에 들어간 사진은 그대로 남아요." : "저장된 내용도 함께 지워져요.";
    if (!confirm(`'${e.name}'을(를) 라이브러리에서 지울까요? ${where}${n ? ` 이 자료를 넣은 작업 ${n}개에서도 빠져요.` : ""}`)) return;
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
      if (r === null) { setLate({ job: j.job }); setNote("기다리기를 멈췄어요. 결과가 도착하면 여기서 알려 줄게요."); }
      else {
        const k = await fetch(`/api/admin/work?id=${w.id}`).then((x) => x.json());
        setW(k.work); setView("preview"); setUndo(null); setShowList(true);
        if (r.truncated) setNote("결과가 길어 중간에 끊겼어요. '이어서 써 줘'라고 요청해 보세요.");
      }
    } catch (e) { setErr((e as Error).message || "AI 결과를 받지 못했어요."); }
    setBusy(false);
  }
  const takeLate = () => { if (!late?.text) return; const text = late.text; change((x) => ({ ...x, prevDraft: x.draft, draft: text })); setLate(null); setNote(""); };

  // ── 검토: 남기기 / 빼기 / 되돌리기. 결정 하나는 바로 되돌릴 수 있다 ──
  const remember = (label: string) => { if (w) setUndo({ draft: w.draft, prevDraft: w.prevDraft, label }); };
  const doUndo = () => { if (!undo) return; const u = undo; change((x) => ({ ...x, draft: u.draft, prevDraft: u.prevDraft })); setUndo(null); };
  const resolveMark = (i: number, keep: boolean) => {
    remember(keep ? "덧붙인 부분 남기기" : "덧붙인 부분 빼기");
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
    remember(keep ? "덧붙인 부분 모두 남기기" : "덧붙인 부분 모두 빼기");
    change((x) => ({ ...x, draft: tidy(x.draft.replace(MARK, (_a, inner: string) => (keep ? inner : ""))), prevDraft: x.prevDraft ? tidy(x.prevDraft.replace(MARK, (_a, inner: string) => (keep ? inner : ""))) : x.prevDraft }));
  };
  const OPS = { keep: keepHunk, revert: revertHunk, drop: dropHunk };
  const OP_LABEL = { keep: "바뀐 문단 남기기", revert: "바뀐 문단 되돌리기", drop: "바뀐 문단 빼기" };
  const resolveHunk = (k: number, op: keyof typeof OPS) => {
    const h = hunks[k]; if (!h) return;
    remember(OP_LABEL[op]);
    change((x) => { const r = OPS[op](x.prevDraft ?? "", x.draft, h); return { ...x, prevDraft: r.prev, draft: r.draft }; });
    closePick(true);
  };
  const resolveAllHunks = (keep: boolean) => { remember(keep ? "바뀐 곳 모두 남기기" : "바뀐 곳 모두 되돌리기"); change((x) => (keep ? { ...x, prevDraft: x.draft } : { ...x, draft: x.prevDraft ?? x.draft })); };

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
        remember("문단 다시 쓰기");
        change((x) => { const cur = blocks(x.draft); const idx = cur[bi] === original ? bi : cur.indexOf(original); return idx < 0 ? x : { ...x, ...replaceBlock(x.draft, idx, r.text) }; });
        closePick(false);
      }
    } catch (e) { setErr((e as Error).message); setPart((p) => (p ? { ...p, busy: false } : p)); }
  }

  // ── 발행 ──
  function openPublish() {
    if (!w) return;
    const first = w.draft.split(/\n{2,}/).find((p) => p.trim() && !/^(#|!\[|```|>|-|\d+\.)/.test(p.trim())) ?? "";
    setPub({ cat: cats[0]?.id ?? "", slug: `${today()}-${Math.random().toString(36).slice(2, 6)}`, excerpt: first.replace(/[*_`[\]]/g, "").replace(/\s+/g, " ").slice(0, 120), status: "published" });
    requestAnimationFrame(() => requestAnimationFrame(() => { pubBox.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); pubBox.current?.querySelector("select")?.focus({ preventScroll: true }); }));
  }
  async function publish() {
    if (!w || !pub) return;
    setBusy(true); setErr("");
    try {
      const title = w.title.trim() || w.suggestedTitle || "";
      if (!title) throw new Error("제목을 정해 주세요.");
      // 글에는 초안에 실제로 들어간 사진만 붙인다(글·코드·메모 자료는 글에 붙지 않는다)
      const used = Object.fromEntries(Object.entries(photosMap).filter(([n]) => w.draft.includes(`photo:${n})`)));
      const cover = Object.values(used)[0];
      const r = await fetch("/api/admin/posts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ isNew: true, slug: pub.slug, title, category: pub.cat, excerpt: pub.excerpt, body: w.draft, status: pub.status, photos: used, cover: cover ? { key: cover.key, w: cover.w, h: cover.h } : undefined, files: [] }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "발행하지 못했어요.");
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
  const curStyle = STYLES.find((s) => s[0] === w?.style) ?? STYLES[0];

  return (
    <div className="ws">
      <div className="ws-top">
        <select className="ws-pick" value={w?.id ?? ""} onChange={(e) => openWork(e.target.value)} aria-label="작업 고르기">
          {!w && <option value="">작업을 고르세요</option>}
          {works.map((x) => <option key={x.id} value={x.id}>{x.status === "published" ? "발행 · " : ""}{x.title} · {shortDate(x.updatedAt)}</option>)}
        </select>
        <button type="button" className="btn solid" onClick={() => newWork()}>새 작업</button>
        <button type="button" className="btn" onClick={(e) => openDrawer(e.currentTarget)}>라이브러리 <span className="num ws-count">{lib.length}</span></button>
        {w && (
          <div className="ws-menu">
            <button type="button" className="btn quiet ws-more" aria-expanded={menu} aria-haspopup="true" aria-label="작업 메뉴" onClick={() => setMenu(!menu)}>⋯</button>
            {menu && (
              <div className="ws-menu-pop" role="menu">
                <button type="button" role="menuitem" onClick={() => { setMenu(false); newWork(w.id); }}>같은 자료로 새 작업</button>
                <button type="button" role="menuitem" className="danger-text" onClick={() => { setMenu(false); setDelAsk(true); }}>작업 지우기…</button>
              </div>
            )}
          </div>
        )}
        <span className="ws-status hint" role="status" aria-live="polite">
          {saveState === "saving" ? "저장 중…" : saveState === "saved" ? "저장됨" : saveState === "error" ? <span className="err">저장하지 못했어요</span> : ""}
          {ai ? <span className="ws-ai">{ai}</span> : null}
        </span>
      </div>
      <p className="hint ws-rule">작업과 발행한 글은 따로 저장돼요. 작업을 지워도 글은 남고, 글을 지워도 작업은 남아요.</p>
      {delAsk && w && (
        <div className="ws-confirm" role="group" aria-labelledby="wsDelT">
          <p id="wsDelT"><b>&lsquo;{w.title || w.suggestedTitle || "제목 없는 작업"}&rsquo; 작업을 지울까요?</b></p>
          <p className="hint">넣은 자료 목록, 요청 기록, 초안이 지워지고 되돌릴 수 없어요. {w.slug ? "발행한 글은 그대로 남아요." : "아직 발행하지 않은 초안도 함께 사라져요."}</p>
          {onlyHere.text + onlyHere.photo > 0 && (
            <fieldset className="ws-radio">
              <legend>이 작업에만 쓴 자료</legend>
              <label className="check"><input type="radio" name="wsdrop" checked={delDrop === "none"} onChange={() => setDelDrop("none")} />라이브러리에 남겨 두기</label>
              {onlyHere.text > 0 && <label className="check"><input type="radio" name="wsdrop" checked={delDrop === "text"} onChange={() => setDelDrop("text")} />글·코드·메모 {onlyHere.text}개를 저장소에서 지우기</label>}
              {onlyHere.photo > 0 && <label className="check"><input type="radio" name="wsdrop" checked={delDrop === "all"} onChange={() => setDelDrop("all")} />{onlyHere.text > 0 ? `글·코드·메모 ${onlyHere.text}개를 지우고 ` : ""}사진 {onlyHere.photo}장도 라이브러리에서 빼기(글에 들어간 사진은 남아요)</label>}
            </fieldset>
          )}
          <div className="btn-row">
            <button type="button" className="btn danger" disabled={busy} onClick={deleteWork}>{busy ? <><span className="ws-spin" aria-hidden="true" />지우는 중…</> : "작업 지우기"}</button>
            <button type="button" className="btn quiet" onClick={() => { setDelAsk(false); setDelDrop("none"); }}>취소</button>
          </div>
        </div>
      )}
      {err && <p className="err" role="alert">{err}</p>}
      {note && <p className="hint ws-note" role="status">{note}</p>}
      {late?.text !== undefined && (
        <div className="ws-late" role="status">
          <span>기다리기를 멈춘 AI 초안이 도착했어요.</span>
          <span className="btn-row"><button type="button" className="btn solid" onClick={takeLate}>이 초안으로 바꾸기</button><button type="button" className="btn quiet" onClick={() => { setLate(null); setNote(""); dirty.current = true; setW((x) => (x ? { ...x } : x)); }}>버리기</button></span>
        </div>
      )}

      {ai === undefined ? (
        <div className="ws-skel ws-skel-page" role="status" aria-label="불러오는 중"><i /><i /><i style={{ width: "40%" }} /></div>
      ) : !w ? (
        <div className="ws-empty">
          <p><b>메모에서 시작해 내 글로.</b></p>
          <p className="hint">사진, 글, 코드, 메모를 모으고 요청을 적으면 AI가 초안을 써요. 자료에 없던 내용은 따로 표시돼 남길지 뺄지 고를 수 있어요.</p>
          {ai ? <button type="button" className="btn solid" onClick={() => newWork()}>새 작업 시작</button> : (
            <span className="btn-row"><Link className="btn solid" href="/me#ai">AI 연결하기</Link><button type="button" className="btn quiet" onClick={() => newWork()}>먼저 자료만 모으기</button></span>
          )}
          {!ai && <p className="hint">AI를 쓰려면 내 API 키가 필요해요. 요금은 그 키의 계정으로 나가요.</p>}
        </div>
      ) : (
        <div className="ws-grid">
          <div className="ws-left">
            <section className="ws-panel" aria-labelledby="wsEv">
              <div className="ws-panel-head">
                <h2 id="wsEv">자료 <span className="num hint">{w.refs.length}</span></h2>
                {open && <button type="button" className="btn ws-add-ev" onClick={(e) => openDrawer(e.currentTarget)}><Icon name="up" />자료 넣기</button>}
              </div>
              {w.refs.length === 0 ? <p className="hint">&ldquo;자료 넣기&rdquo;로 라이브러리를 열어 사진, 글, 코드, 메모를 이 작업에 넣어요.</p> : (
                <ul className="ws-refs">
                  {w.refs.map((r) => {
                    const e = evById.get(r.id); if (!e) return null;
                    return (
                      <li key={r.id}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {e.photo ? <img src={thumb(e.photo.key)} alt="" width={48} height={48} /> : <span className={`ws-kind k-${e.kind}`} aria-hidden="true">{KIND_NAME[e.kind]}</span>}
                        <div className="ws-ref-t"><b>{e.name}</b>{e.preview && <small>{e.preview.slice(0, 80)}</small>}</div>
                        {e.kind !== "photo" ? (
                          <select value={r.role} aria-label={`${e.name}의 쓰임`} disabled={!open} onChange={(ev) => change((x) => ({ ...x, refs: x.refs.map((y) => (y.id === r.id ? { ...y, role: ev.target.value as Role } : y)) }))}>
                            {ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                          </select>
                        ) : <span className="ws-role-fixed">사진 {r.num}</span>}
                        {open && <button type="button" className="ws-x" aria-label={`${e.name} 빼기`} onClick={() => removeRef(r.id)}><Icon name="x" /></button>}
                      </li>
                    );
                  })}
                </ul>
              )}
              {w.refs.some((r) => evById.get(r.id)?.kind !== "photo") && <p className="hint ws-roles">근거 자료는 내용의 근거로, 말투 참고는 문체만 따라 하고, 고칠 원고는 그 글을 바탕으로 고쳐 써요.</p>}
            </section>

            <section className="ws-panel" aria-labelledby="wsAsk">
              <h2 id="wsAsk">{w.draft ? "고칠 점" : "요청"}</h2>
              <div className="seg ws-tone" role="radiogroup" aria-label="말투">
                {STYLES.map(([k, l]) => <label key={k}><input type="radio" name="wsstyle" checked={w.style === k} disabled={!open} onChange={() => setStyle(k)} /><span>{l}</span></label>)}
              </div>
              <p className="hint ws-tone-hint">{curStyle[2]} 새 작업도 이 말투로 시작해요.</p>
              {w.turns.length > 0 && (
                <details className="ws-turns">
                  <summary>지난 요청 {w.turns.length}개</summary>
                  <ol>{w.turns.map((t, i) => <li key={i}><button type="button" className="ws-linkish" disabled={!open} onClick={() => { setPrompt(t.prompt); promptRef.current?.focus(); }}>{t.prompt}</button></li>)}</ol>
                </details>
              )}
              <textarea ref={promptRef} rows={4} maxLength={4000} value={prompt} onChange={(e) => setPrompt(e.target.value)} disabled={!open} aria-label={w.draft ? "초안을 어떻게 고칠지" : "어떤 글을 쓸지"}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (ai) run(); } }}
                placeholder={w.draft ? "예: 두 번째 문단을 더 짧게, 마지막에 다음 계획을 덧붙여 줘." : "예: 이 메모와 화면으로, 이 기술을 고른 이유를 설명하는 개발 회고를 써 줘. 독자는 처음 해 보는 사람이야."} />
              {(snippets.length > 0 || prompt.trim()) && open && (
                <div className="ws-snips" aria-label="자주 쓰는 요청">
                  {snippets.map((s) => (
                    <span key={s} className="ws-snip"><button type="button" title={s} onClick={() => { setPrompt((p) => (p.trim() ? `${p.trim()}\n${s}` : s)); promptRef.current?.focus(); }}>{s.length > 24 ? `${s.slice(0, 24)}…` : s}</button><button type="button" className="ws-snip-x" aria-label={`'${s}' 자주 쓰는 요청에서 빼기`} onClick={() => saveSnippets(snippets.filter((x) => x !== s))}><Icon name="x" /></button></span>
                  ))}
                  {prompt.trim() && !snippets.includes(prompt.trim()) && snippets.length < 12 && <button type="button" className="ws-snip-add" onClick={() => saveSnippets([...snippets, prompt.trim()])}>+ 이 요청 저장</button>}
                </div>
              )}
              <div className="btn-row ws-run">
                <button type="button" className="btn solid" disabled={busy || !ai || !open} onClick={run}>{busy ? <><span className="ws-spin" aria-hidden="true" />{w.draft ? "고치는 중…" : "쓰는 중…"}</> : w.draft ? "초안 고치기" : "초안 만들기"}</button>
                {busy && <button type="button" className="btn quiet" onClick={() => { stop.current = true; }}>그만 기다리기</button>}
                {!busy && ai && open && <span className="hint ws-kbd"><kbd>⌘</kbd>+<kbd>Enter</kbd></span>}
              </div>
              {!ai && <p className="hint">AI 연결이 없어요. <Link href="/me#ai">내 정보 &gt; AI 연결</Link>에서 내 API 키를 넣어 주세요.</p>}
            </section>
          </div>

          <section className="ws-panel ws-draft" aria-labelledby="wsDraft">
            <div className="ws-draft-head">
              <h2 id="wsDraft">초안</h2>
              {w.draft && (
                <div className="seg-btns ws-view" role="group" aria-label="초안 보기">
                  <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")}>미리보기</button>
                  <button type="button" aria-pressed={view === "edit"} disabled={!open} onClick={() => setView("edit")}>직접 고치기</button>
                </div>
              )}
            </div>
            <label className="field"><span>제목</span>
              <input type="text" value={w.title} maxLength={120} disabled={!open} placeholder={w.suggestedTitle ? `AI 제안: ${w.suggestedTitle}` : "제목(비워 두면 AI 제안을 써요)"} onChange={(e) => change((x) => ({ ...x, title: e.target.value }))} />
            </label>
            {w.suggestedTitle && !w.title && open && <button type="button" className="btn quiet ws-sugg" onClick={() => change((x) => ({ ...x, title: x.suggestedTitle ?? "" }))}>제안 제목 쓰기</button>}

            {!w.draft ? (busy ? (
              <div className="ws-skel" role="status" aria-label="AI가 자료를 읽고 쓰는 중이에요">
                <p className="ws-skel-t"><span className="ws-spin" aria-hidden="true" />AI가 자료를 읽고 쓰는 중이에요. 길면 1~2분 걸려요.</p>
                <i style={{ width: "62%" }} /><i /><i /><i style={{ width: "84%" }} /><i className="ws-skel-img" /><i /><i style={{ width: "70%" }} />
              </div>
            ) : <p className="hint ws-wait">자료를 넣고 요청을 적은 뒤 &ldquo;초안 만들기&rdquo;를 눌러 주세요.</p>) : (
              <>
                {open && (reviewCount > 0 || undo) && (
                  <div className="ws-review" role="region" aria-label="검토할 곳">
                    <div className="ws-review-bar">
                      {reviewCount > 0 ? <b>검토할 곳 {reviewCount}곳</b> : <b>검토를 마쳤어요</b>}
                      {reviewCount > 0 && view === "preview" && (
                        <span className="btn-row">
                          <button type="button" className="btn quiet" onClick={() => go(-1)} aria-label="이전 검토할 곳 (K)"><Icon name="up" /></button>
                          <span className="num hint">{cursor >= 0 ? `${cursor + 1} / ${reviewCount}` : `– / ${reviewCount}`}</span>
                          <button type="button" className="btn quiet" onClick={() => go(1)} aria-label="다음 검토할 곳 (J)"><Icon name="down" /></button>
                        </span>
                      )}
                      {undo && <button type="button" className="btn quiet ws-undo" onClick={doUndo}>되돌리기: {undo.label}</button>}
                      {reviewCount > 0 && <button type="button" className="ws-linkish" aria-expanded={showList} onClick={() => setShowList(!showList)}>{showList ? "목록 접기" : "목록 보기"}</button>}
                    </div>
                    {reviewCount > 0 && <p className="hint">형광은 AI가 자료에 없던 내용을 덧붙인 곳, 테두리는 이번에 바뀐 문단이에요. 미리보기에서 눌러 고르거나 J·K로 옮겨 다녀요. 덧붙인 부분을 모두 정해야 발행할 수 있어요.</p>}
                    {showList && reviewCount > 0 && (
                      <div className="ws-review-list">
                        {marks.length > 0 && (
                          <>
                            <ul>{marks.map((m, i) => (
                              <li key={i}><span className="ws-tag add">덧붙임</span><span className="ws-review-t">{m.length > 140 ? `${m.slice(0, 140)}…` : m}</span>
                                <span className="btn-row"><button type="button" className="btn quiet" onClick={() => resolveMark(i, true)}>남기기</button><button type="button" className="btn quiet danger-text" onClick={() => resolveMark(i, false)}>빼기</button></span>
                              </li>))}
                            </ul>
                            <div className="btn-row"><button type="button" className="btn quiet" onClick={() => resolveAllMarks(true)}>덧붙인 부분 모두 남기기</button><button type="button" className="btn quiet" onClick={() => resolveAllMarks(false)}>모두 빼기</button></div>
                          </>
                        )}
                        {hunks.length > 0 && (
                          <div className="btn-row ws-chg-row"><span className="ws-tag chg">바뀐 문단 {hunks.length}곳</span><button type="button" className="btn quiet" onClick={() => resolveAllHunks(true)}>모두 남기기</button><button type="button" className="btn quiet" onClick={() => resolveAllHunks(false)}>모두 되돌리기</button></div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {view === "edit"
                  ? <textarea className="ws-edit" rows={24} value={w.draft} onChange={(e) => change((x) => ({ ...x, draft: e.target.value }))} aria-label="초안 마크다운" />
                  : (
                    <div className={`ws-preview-box${busy ? " is-busy" : ""}${open ? " can-pick" : ""}`} ref={previewBox} onClick={open ? onPreviewClick : undefined}
                      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && open && (e.target as HTMLElement).matches("[data-m], .ai-chg, .ai-del")) { e.preventDefault(); pickAt(e.target as HTMLElement); } }}>
                      <div className="prose ws-preview" dangerouslySetInnerHTML={{ __html: html }} />
                      {pick && (
                        <div className={`ws-pick-pop${pick.above ? " above" : ""}`} ref={popRef} role="group" aria-label="이 부분 고르기" style={{ top: pick.top, left: pick.left }}>
                          <div className="ws-pop-row">
                            {pick.mark !== undefined ? (
                              <>
                                <span className="ws-pop-l">AI가 덧붙인 부분</span>
                                <button type="button" onClick={() => resolveMark(pick.mark!, true)}>남기기</button>
                                <button type="button" className="danger-text" onClick={() => resolveMark(pick.mark!, false)}>빼기</button>
                              </>
                            ) : pick.hunk !== undefined && hunks[pick.hunk]?.newLen === 0 ? (
                              <>
                                <span className="ws-pop-l">AI가 지운 문단</span>
                                <button type="button" onClick={() => resolveHunk(pick.hunk!, "revert")}>되살리기</button>
                                <button type="button" onClick={() => resolveHunk(pick.hunk!, "keep")}>빼 둔 채로</button>
                              </>
                            ) : pick.hunk !== undefined ? (
                              <>
                                <span className="ws-pop-l">바뀐 문단</span>
                                <button type="button" onClick={() => resolveHunk(pick.hunk!, "keep")}>남기기</button>
                                {(hunks[pick.hunk]?.oldLen ?? 0) > 0 && <button type="button" onClick={() => resolveHunk(pick.hunk!, "revert")}>되돌리기</button>}
                                <button type="button" className="danger-text" onClick={() => resolveHunk(pick.hunk!, "drop")}>빼기</button>
                              </>
                            ) : <span className="ws-pop-l">이 문단</span>}
                            <button type="button" className="ws-pick-x" aria-label="닫기" onClick={() => closePick(true)}><Icon name="x" /></button>
                          </div>
                          {pick.block !== undefined && (
                            <div className="ws-pop-row ws-pop-sub">
                              <button type="button" aria-pressed={sources !== null} onClick={showSources}>근거 보기</button>
                              <button type="button" aria-pressed={!!part?.open} onClick={() => { setSources(null); setPart(part?.open ? null : { open: true, text: "", busy: false }); }}>이 문단만 다시 쓰기</button>
                            </div>
                          )}
                          {sources === "loading" && <p className="ws-pop-note"><span className="ws-spin" aria-hidden="true" />자료에서 찾는 중…</p>}
                          {Array.isArray(sources) && (
                            sources.length ? (
                              <ul className="ws-sources">{sources.map((s) => (
                                <li key={s.id}><b>{s.name}</b> <span className="num">{s.kind === "photo" ? "이 문단에 들어간 사진" : `겹침 ${Math.round(s.score * 100)}%`}</span>{s.snippet && <q>{s.snippet}</q>}</li>
                              ))}</ul>
                            ) : <p className="ws-pop-note">넣은 자료에서 비슷한 내용을 찾지 못했어요. AI가 새로 쓴 문장일 수 있어요.</p>
                          )}
                          {part?.open && (
                            <form className="ws-part" onSubmit={(e) => { e.preventDefault(); if (part.text.trim()) rewritePart(part.text.trim()); }}>
                              <div className="ws-part-presets">{PART_PRESETS.map((p) => <button key={p} type="button" disabled={part.busy} onClick={() => rewritePart(p)}>{p}</button>)}</div>
                              <input type="text" value={part.text} maxLength={500} disabled={part.busy} placeholder="어떻게 바꿀지 직접 적기" aria-label="이 문단을 어떻게 바꿀지" onChange={(e) => setPart({ ...part, text: e.target.value })} />
                              {part.busy && <p className="ws-pop-note"><span className="ws-spin" aria-hidden="true" />이 문단을 다시 쓰는 중…</p>}
                            </form>
                          )}
                          {pickBlockText && part?.open && !part.busy && <p className="ws-pop-note">바꾼 문단은 &lsquo;바뀐 문단&rsquo;으로 표시돼 되돌릴 수 있어요.</p>}
                        </div>
                      )}
                      {busy && <div className="ws-busy" role="status"><span className="ws-spin" aria-hidden="true" />AI가 고치는 중이에요</div>}
                    </div>
                  )}
                <div className="ws-actions">
                  {done || w.status === "published" ? (
                    <div className="ws-success" role="status">
                      <p className="ws-success-t"><b>{done?.status === "draft" ? "임시 저장했어요" : "발행했어요"}</b> &lsquo;{w.title || w.suggestedTitle}&rsquo;</p>
                      <div className="btn-row">
                        {w.slug && <Link className="btn solid" href={`/posts/${w.slug}`}>글 보기</Link>}
                        <button type="button" className="btn" onClick={() => newWork(w.id)}>같은 자료로 새 작업</button>
                        <button type="button" className="btn quiet" onClick={() => newWork()}>새 작업</button>
                      </div>
                      <p className="hint">{done?.dropped ? `이 작업에만 쓴 글 자료 ${done.dropped}개는 지웠어요(자료 보관 꺼짐). ` : ""}이 작업은 기록으로 남아요. 글은 <Link href={w.slug ? `/admin/write?slug=${w.slug}` : "/admin"}>글쓰기 화면</Link>에서 고쳐요.</p>
                    </div>
                  ) : pub ? (
                    <div className="ws-pub" ref={pubBox}>
                      <label className="field"><span>카테고리</span><select value={pub.cat} onChange={(e) => setPub({ ...pub, cat: e.target.value })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                      <label className="field"><span>주소</span><input type="text" value={pub.slug} onChange={(e) => setPub({ ...pub, slug: e.target.value.toLowerCase() })} /><small className="hint">/posts/{pub.slug} · 영문 소문자, 숫자, 하이픈</small></label>
                      <label className="field"><span>요약</span><input type="text" value={pub.excerpt} maxLength={200} onChange={(e) => setPub({ ...pub, excerpt: e.target.value })} /></label>
                      <div className="seg" role="radiogroup" aria-label="공개 여부">
                        <label><input type="radio" name="wspub" checked={pub.status === "published"} onChange={() => setPub({ ...pub, status: "published" })} /><span>바로 발행</span></label>
                        <label><input type="radio" name="wspub" checked={pub.status === "draft"} onChange={() => setPub({ ...pub, status: "draft" })} /><span>임시 저장</span></label>
                      </div>
                      <label className="check"><input type="checkbox" checked={w.keep} onChange={(e) => change((x) => ({ ...x, keep: e.target.checked }))} />자료 보관: 발행한 뒤에도 글·코드·메모 자료를 라이브러리에 남겨요</label>
                      <p className="hint">글에는 초안에 들어간 사진만 붙어요. 글·코드·메모 자료는 글에 붙지 않아요.</p>
                      <div className="btn-row"><button type="button" className="btn solid" disabled={busy || !pub.cat} onClick={publish}>{busy ? <><span className="ws-spin" aria-hidden="true" />보내는 중…</> : pub.status === "draft" ? "임시 저장" : "발행"}</button><button type="button" className="btn quiet" onClick={() => setPub(null)}>취소</button></div>
                    </div>
                  ) : (
                    <div className="btn-row">
                      {w.prevDraft && w.prevDraft !== w.draft && <button type="button" className="btn quiet" onClick={() => { remember("이전 초안으로"); change((x) => ({ ...x, draft: x.prevDraft ?? x.draft, prevDraft: x.draft })); }}>이전 초안으로</button>}
                      <button type="button" className={`btn solid${marks.length ? " is-locked" : ""}`} disabled={busy || marks.length > 0} onClick={openPublish}>발행하기</button>
                      {marks.length > 0 && <span className="hint">AI가 덧붙인 부분 {marks.length}곳을 정하면 발행할 수 있어요.</span>}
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
          <h2 id="wsLib">라이브러리 <span className="num hint">{lib.length}</span></h2>
          <button type="button" className="ws-x" ref={drawerClose} aria-label="라이브러리 닫기" onClick={closeDrawer}><Icon name="x" /></button>
        </div>
        <div className="ws-add">
          <button type="button" className="btn solid" onClick={() => fileIn.current?.click()}><Icon name="up" />올리기</button>
          <button type="button" className="btn" aria-expanded={memo !== null} onClick={() => { setRec(null); setMemo(memo === null ? "" : null); }}><Icon name="pen" />메모 쓰기</button>
          <button type="button" className="btn" aria-expanded={!!rec} onClick={openRecords}>내 기록에서</button>
          {lib.length > 0 && <button type="button" className="btn quiet" aria-pressed={selMode} onClick={() => { setSelMode(!selMode); setSel(new Set()); setSelConfirm(false); }}>{selMode ? "고르기 끝" : "여러 개 고르기"}</button>}
          <input ref={fileIn} type="file" multiple hidden accept="image/*,.heic,.heif,.md,.markdown,.txt,.csv,.log,.js,.mjs,.ts,.tsx,.jsx,.py,.rb,.go,.rs,.java,.kt,.swift,.c,.h,.cpp,.cs,.php,.sh,.sql,.yml,.yaml,.toml,.json,.html,.css,.scss,.tf,.ino" onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
        </div>
        <p className="hint ws-lib-note">사진, 글(.md·.txt), 코드 파일을 올리거나 여기로 끌어다 놓아요. &lsquo;내 기록에서&rsquo;로 지난 글, 글에 달린 반응, 지난 작업도 자료로 넣어요. 자료는 비공개 저장소(S3)에 두고, 지우면 함께 지워져요. 사진은 지워도 글에 들어간 사진은 남아요.</p>
        {libErr && <p className="err" role="alert">{libErr}</p>}
        {memo !== null && (
          <div className="ws-memo">
            <textarea rows={5} value={memo} maxLength={20000} autoFocus placeholder="생각나는 대로 적어 주세요. 문장이 아니어도 괜찮아요." aria-label="메모" onChange={(e) => setMemo(e.target.value)} />
            <div className="btn-row"><button type="button" className="btn solid" disabled={!memo.trim()} onClick={saveMemo}>{open ? "저장하고 이 작업에 넣기" : "저장"}</button><button type="button" className="btn quiet" onClick={() => setMemo(null)}>취소</button></div>
          </div>
        )}
        {rec && (
          <div className="ws-rec" role="group" aria-label="내 기록에서 가져오기">
            <span className="seg" role="radiogroup" aria-label="기록 종류">
              {REC_TABS.map(([k, l]) => <label key={k}><input type="radio" name="rectab" checked={rec.tab === k} onChange={() => setRec({ ...rec, tab: k, q: "" })} /><span>{l}{rec.list ? ` ${rec.list.filter((x) => x.kind === k).length}` : ""}</span></label>)}
            </span>
            <p className="hint">{REC_TABS.find((t) => t[0] === rec.tab)![2]}. 넣는 순간의 내용을 자료로 복사해요.{open ? " 넣으면 이 작업에도 바로 들어가요." : ""}</p>
            <input type="search" value={rec.q} placeholder="제목으로 찾기" aria-label="기록 찾기" onChange={(e) => setRec({ ...rec, q: e.target.value })} />
            {rec.tab === "post" && rec.list && (() => {
              // 연재: 지난 화를 한꺼번에 자료로(1화부터 순서대로)
              const groups = new Map<string, Rec[]>();
              for (const x of rec.list) if (x.kind === "post" && x.series) groups.set(x.series, [...(groups.get(x.series) ?? []), x]);
              return groups.size ? (
                <div className="ws-rec-series">
                  {[...groups.entries()].map(([name, l]) => (
                    <button key={name} type="button" className="btn quiet" disabled={!!rec.adding} onClick={async () => { for (const x of [...l].sort((a, b) => (a.seriesNo ?? 1) - (b.seriesNo ?? 1))) await addRecord(x); }}>
                      연재 「{name}」 {l.length}편 모두 넣기
                    </button>
                  ))}
                </div>
              ) : null;
            })()}
            {!rec.list ? <p className="hint ws-rec-load">불러오는 중…</p> : (() => {
              const rows = rec.list.filter((x) => x.kind === rec.tab && (!rec.q.trim() || x.title.toLowerCase().includes(rec.q.trim().toLowerCase())));
              const taken = new Set(lib.map((e) => e.name));
              return rows.length ? (
                <ul className="ws-rec-list">
                  {rows.slice(0, 60).map((x) => {
                    const id = `${x.kind}:${x.ref}`, name = `${KIND_NAME[x.kind]} · ${x.title}`;
                    return (
                      <li key={id}>
                        <span className="ws-rec-t"><b>{x.title}</b><span className="hint">{x.meta}</span></span>
                        {taken.has(name) && <span className="hint">라이브러리에 있음</span>}
                        <button type="button" className="btn quiet" disabled={rec.adding === id} onClick={() => addRecord(x)}>{rec.adding === id ? "넣는 중…" : taken.has(name) ? "다시 넣기" : "넣기"}</button>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="hint">{rec.tab === "reply" ? "댓글이 달린 글이 아직 없어요." : rec.tab === "work" ? "다른 작업이 없어요." : "글이 없어요."}</p>;
            })()}
          </div>
        )}
        {ups.length > 0 && <ul className="ws-ups">{ups.map((u) => <li key={u.id}>{u.name} · {u.fail ? <span className="err">{u.fail}</span> : u.pct < 100 ? `${u.pct}%` : "웹용으로 바꾸는 중…"}{u.fail && <button type="button" className="btn quiet" onClick={() => setUps((x) => x.filter((y) => y.id !== u.id))}>닫기</button>}</li>)}</ul>}
        <div className="ws-lib-tools">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름이나 내용으로 찾기" aria-label="자료 찾기" />
          <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="자료 종류">
            <option value="all">전체 {lib.length}</option>
            {(["photo", "text", "code", "memo", "post", "reply", "work"] as const).filter((k) => k === "photo" || k === "text" || lib.some((e) => e.kind === k)).map((k) => <option key={k} value={k}>{KIND_NAME[k]} {lib.filter((e) => e.kind === k).length}</option>)}
            <option value="unused">안 쓰는 자료 {unusedCount}</option>
          </select>
        </div>
        {selMode && (
          <div className="ws-selbar" role="group" aria-label="고른 자료">
            <span><b className="num">{sel.size}</b>개 골랐어요</span>
            <button type="button" className="btn quiet" onClick={() => setSel(new Set(lib.filter((e) => !(e.usedIn ?? []).length).map((e) => e.id)))}>안 쓰는 자료 모두</button>
            {open && <button type="button" className="btn" disabled={!sel.size} onClick={() => { addRefs(lib.filter((e) => sel.has(e.id))); setSel(new Set()); setSelMode(false); }}>고른 자료 넣기</button>}
            {selConfirm ? (
              <span className="btn-row"><span className="hint">{sel.size}개를 지울까요? 넣은 작업에서도 빠져요.</span><button type="button" className="btn danger" onClick={removeSelected}>지우기</button><button type="button" className="btn quiet" onClick={() => setSelConfirm(false)}>취소</button></span>
            ) : <button type="button" className="btn quiet danger-text" disabled={!sel.size} onClick={() => setSelConfirm(true)}>고른 자료 지우기</button>}
          </div>
        )}
        {shown.length === 0 ? <p className="hint">{q || filter !== "all" ? "맞는 자료가 없어요." : "아직 자료가 없어요. 사진이나 메모부터 올려 보세요."}</p> : (
          <ul className="ws-cards">
            {shown.map((e) => {
              const used = (e.usedIn ?? []).length;
              return (
                <li key={e.id} className={`${inWork.has(e.id) ? "in" : ""}${sel.has(e.id) ? " sel" : ""}`}>
                  {selMode && <label className="ws-card-sel"><input type="checkbox" checked={sel.has(e.id)} aria-label={`${e.name} 고르기`} onChange={(ev) => setSel((x) => { const n = new Set(x); if (ev.target.checked) n.add(e.id); else n.delete(e.id); return n; })} /></label>}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {e.photo ? <img src={thumb(e.photo.key)} alt="" loading="lazy" width={e.photo.w} height={e.photo.h} /> : <div className="ws-card-t"><p>{e.preview}</p></div>}
                  <div className="ws-card-meta"><span className={`ws-kind k-${e.kind}`}>{KIND_NAME[e.kind]}</span><span className={used ? "" : "none"}>{used ? `작업 ${used}개` : "안 씀"}{e.photo ? "" : ` · ${(e.chars ?? 0).toLocaleString()}자`}</span></div>
                  <div className="ws-card-f">
                    <span className="ws-card-n" title={e.name}>{e.name}</span>
                    {!selMode && (
                      <span className="ws-card-acts">
                        {open && (inWork.has(e.id) ? <span className="ws-in">넣음</span> : <button type="button" className="btn quiet" onClick={() => addRefs([e])}>넣기</button>)}
                        <button type="button" className="ws-x" aria-label={`${e.name} 지우기`} onClick={() => removeEv(e)}><Icon name="x" /></button>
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
