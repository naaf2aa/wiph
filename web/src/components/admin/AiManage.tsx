"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { tNow, useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

type Cand = { id: string; kind: "post" | "bpost" | "comment"; where: string; who: string; at: string; title: string; text: string; href: string; stats?: string };
type Result = { intent: "collect" | "delete" | "unpublish"; matches: { id: string; reason: string }[] };
const EXAMPLES = ["ads", "greetings", "topic", "unanswered"] as const;

async function api(body: Record<string, unknown>) {
  const r = await fetch("/api/admin/ai-manage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: tNow("admin", "common.badResponse") }));
  if (!r.ok) throw new Error(j.error ?? tNow("admin", "aim.failed"));
  return j;
}

/* 관리 > 콘텐츠 > AI 정리 */
export function AiManage({ aiName }: { aiName: string | null }) {
  const tt = useT("admin");
  const [prompt, setPrompt] = useState("");
  const [scope, setScope] = useState<Set<string>>(new Set(["post", "bpost", "comment"]));
  const [days, setDays] = useState(0);
  const [busy, setBusy] = useState<"" | "run" | "apply">("");
  const [cands, setCands] = useState<Map<string, Cand>>(new Map());
  const [res, setRes] = useState<Result | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<"" | "delete" | "unpublish">("");
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);

  async function run() {
    setBusy("run"); setMsg(null); setRes(null); setSel(new Set()); setConfirm(""); stop.current = false;
    try {
      const j = await api({ action: "run", prompt, scope: [...scope], days });
      setCands(new Map((j.candidates as Cand[]).map((c) => [c.id, c])));
      setMsg({ text: tt("aiManage.aiIsReviewingItems", { n: j.candidates.length }) });
      const until = Date.now() + 5 * 60_000;
      while (!stop.current && Date.now() < until) {
        await new Promise((ok) => setTimeout(ok, 2500));
        const s = await (await fetch(`/api/ai?job=${j.job}`)).json();
        if (s.status === "error") throw new Error(s.error || tt("aiManage.theAiCouldntPick"));
        if (s.status === "done") {
          const r = JSON.parse(s.text) as Result;
          setRes(r);
          setSel(new Set(r.intent === "collect" ? [] : r.matches.map((m) => m.id)));
          setMsg({ text: r.matches.length ? `${tt("aim.picked", { n: r.matches.length })}${s.truncated ? tt("aiManage.theResultWasLong") : ""}` : tt("aiManage.foundNothingMatchingThe") });
          break;
        }
      }
    } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy("");
  }
  async function apply(op: "delete" | "unpublish") {
    setBusy("apply"); setMsg(null);
    try {
      const j = await api({ action: "apply", op, ids: [...sel] });
      setMsg({ text: `${tt(op === "delete" ? "aim.doneDelete" : "aim.doneUnpublish", { n: j.done })}${j.failed.length ? tt("aiManage.couldntProcessTheyMay", { n: j.failed.length }) : ""}`, err: j.failed.length > 0 });
      setRes((r) => (r ? { ...r, matches: r.matches.filter((m) => !sel.has(m.id) || j.failed.includes(m.id)) } : r));
      setSel(new Set()); setConfirm("");
    } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy("");
  }
  const rows = (res?.matches ?? []).map((m) => ({ ...m, c: cands.get(m.id) })).filter((x) => x.c);
  const selPosts = [...sel].filter((id) => id.startsWith("p:")).length;
  const copy = () => {
    const t = rows.map((x) => `${tt(`aim.kind.${x.c!.kind}`)}\t${x.c!.title}\t${location.origin}${x.c!.href}\t${x.reason}`).join("\n");
    navigator.clipboard?.writeText(t).then(() => setMsg({ text: tt("aiManage.copiedTheListYou") }));
  };

  if (!aiName) return <div className="banner warn"><span>{rich(tt("aiManage.noAiConnectionAdd"), { link: <Link href="/me#ai">{tt("aiPanel.myAccountAiConnection")}</Link> })}</span></div>;
  return (
    <div className="aim">
      <section className="aim-ask admin-box">
        <label className="field"><span>{tt("aiManage.request")} <small className="hint">{aiName}</small></span>
          <textarea rows={3} maxLength={1000} value={prompt} placeholder={tt("aiManage.eGCollectOnly")} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && prompt.trim().length >= 4 && !busy) { e.preventDefault(); run(); } }} />
        </label>
        <div className="aim-ex">{EXAMPLES.map((x) => <button key={x} type="button" className="btn quiet" onClick={() => setPrompt(tt(`aim.ex.${x}`))}>{tt(`aim.ex.${x}`)}</button>)}</div>
        <div className="aim-opts">
          <span className="hint">{tt("aiManage.whereToLook")}</span>
          {(["post", "bpost", "comment"] as const).map((k) => <label key={k} className="check"><input type="checkbox" checked={scope.has(k)} onChange={(e) => setScope((s) => { const n = new Set(s); if (e.target.checked) n.add(k); else n.delete(k); return n; })} />{tt(`aim.kind.${k}`)}</label>)}
          <select value={days} aria-label={tt("adminStats.period")} onChange={(e) => setDays(Number(e.target.value))}><option value={0}>{tt("aiManage.allTime")}</option><option value={7}>{tt("aiManage.last7Days")}</option><option value={30}>{tt("aiManage.last30Days")}</option><option value={90}>{tt("aiManage.last90Days")}</option><option value={365}>{tt("aiManage.lastYear")}</option></select>
          <button type="button" className="btn solid" disabled={!!busy || prompt.trim().length < 4 || !scope.size} onClick={run}>{busy === "run" ? tt("aiManage.picking") : tt("aiManage.handItToAi")}</button>
        </div>
      </section>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      {busy === "run" && <div className="aim-wait" aria-hidden="true">{[0, 1, 2].map((i) => <span key={i} className="cai-skel" style={{ animationDelay: `${i * 120}ms` }} />)}</div>}
      {res && rows.length > 0 && (
        <section className="aim-res" aria-label={tt("aiManage.pickedByAi")}>
          <div className="aim-res-head">
            <b>{tt(`aim.intent.${res.intent}`)} · {tt("homeAdmin.text", { n: rows.length })}</b>
            <label className="check"><input type="checkbox" checked={sel.size === rows.length} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((x) => x.id)) : new Set())} />{tt("polish.selectAll")}</label>
            <span className="aim-acts">
              <button type="button" className="btn quiet" onClick={copy}>{tt("aiManage.copyList")}</button>
              {selPosts > 0 && <button type="button" className="btn" disabled={!!busy} onClick={() => setConfirm("unpublish")}>{tt("aiManage.makeBlogPostsPrivate", { selPosts })}</button>}
              <button type="button" className="btn danger" disabled={!!busy || !sel.size} onClick={() => setConfirm("delete")}>{tt("aiManage.deleteTheSelected", { n: sel.size })}</button>
            </span>
          </div>
          {confirm && (
            <div className="inline-confirm" role="group" aria-label={tt("aiManage.confirm")}>
              <span>{confirm === "delete" ? <><b>{tt("homeAdmin.text", { n: sel.size })}</b>{tt("aiManage.deleteThemDeletedPosts")}</> : <>{rich(tt("aiManage.turnBlogPostsBack"), { b: <b>{tt("aiManage.text", { selPosts })}</b> })}</>}</span>
              <button type="button" className={`btn ${confirm === "delete" ? "danger" : "solid"}`} disabled={!!busy} autoFocus onClick={() => apply(confirm)}>{busy === "apply" ? tt("aiManage.processing") : confirm === "delete" ? tt("menuAdmin.delete2") : tt("aiManage.makePrivate")}</button>
              <button type="button" className="btn quiet" onClick={() => setConfirm("")}>{tt("menuAdmin.cancel")}</button>
            </div>
          )}
          <ul className="aim-list">
            {rows.map(({ id, reason, c }) => (
              <li key={id} className={sel.has(id) ? "sel" : ""}>
                <input type="checkbox" checked={sel.has(id)} aria-label={tt("aiManage.select", { title: c!.title })} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(id); else n.delete(id); return n; })} />
                <div className="aim-item">
                  <span className="aim-meta"><span className="aim-kind">{tt(`aim.kind.${c!.kind}`)}</span>{c!.where} · {c!.who} · <span className="num">{c!.at}</span>{c!.stats ? ` · ${c!.stats}` : ""}</span>
                  <Link href={c!.href} target="_blank"><b>{c!.title}</b></Link>
                  <span className="aim-text">{c!.text}</span>
                  <span className="aim-why">{tt("aiManage.whyAiPickedIt", { reason })}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
