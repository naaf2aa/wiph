"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Cand = { id: string; kind: "post" | "bpost" | "comment"; where: string; who: string; at: string; title: string; text: string; href: string; stats?: string };
type Result = { intent: "collect" | "delete" | "unpublish"; matches: { id: string; reason: string }[] };
const KIND = { post: "블로그 글", bpost: "게시판 글", comment: "댓글" } as const;
const EXAMPLES = ["광고나 홍보로 보이는 댓글만 모아줘", "내용 없이 인사만 한 게시판 글을 지워줘", "키보드 만들기에 관한 글만 모아줘", "질문인데 아직 답이 없는 게시판 글을 찾아줘"];
const INTENT = { collect: "모으기", delete: "지우기 제안", unpublish: "비공개 제안" } as const;

async function api(body: Record<string, unknown>) {
  const r = await fetch("/api/admin/ai-manage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
  if (!r.ok) throw new Error(j.error ?? "실패했어요.");
  return j;
}

/* 관리 > 콘텐츠 > AI 정리 */
export function AiManage({ aiName }: { aiName: string | null }) {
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
      setMsg({ text: `${j.candidates.length}개를 AI가 살펴보는 중이에요. 많으면 1~2분 걸려요.` });
      const until = Date.now() + 5 * 60_000;
      while (!stop.current && Date.now() < until) {
        await new Promise((ok) => setTimeout(ok, 2500));
        const s = await (await fetch(`/api/ai?job=${j.job}`)).json();
        if (s.status === "error") throw new Error(s.error || "AI가 고르지 못했어요.");
        if (s.status === "done") {
          const r = JSON.parse(s.text) as Result;
          setRes(r);
          setSel(new Set(r.intent === "collect" ? [] : r.matches.map((m) => m.id)));
          setMsg({ text: r.matches.length ? `${r.matches.length}개를 골랐어요. 이유를 확인해 주세요.${s.truncated ? " (결과가 길어 일부가 빠졌을 수 있어요.)" : ""}` : "부탁에 맞는 것을 찾지 못했어요." });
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
      setMsg({ text: `${j.done}개를 ${op === "delete" ? "지웠어요" : "비공개(임시 글)로 바꿨어요"}.${j.failed.length ? ` ${j.failed.length}개는 처리하지 못했어요(이미 지워졌을 수 있어요).` : ""}`, err: j.failed.length > 0 });
      setRes((r) => (r ? { ...r, matches: r.matches.filter((m) => !sel.has(m.id) || j.failed.includes(m.id)) } : r));
      setSel(new Set()); setConfirm("");
    } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy("");
  }
  const rows = (res?.matches ?? []).map((m) => ({ ...m, c: cands.get(m.id) })).filter((x) => x.c);
  const selPosts = [...sel].filter((id) => id.startsWith("p:")).length;
  const copy = () => {
    const t = rows.map((x) => `${KIND[x.c!.kind]}\t${x.c!.title}\t${location.origin}${x.c!.href}\t${x.reason}`).join("\n");
    navigator.clipboard?.writeText(t).then(() => setMsg({ text: "목록을 복사했어요. 스프레드시트에 붙여 넣을 수 있어요." }));
  };

  if (!aiName) return <div className="banner warn"><span>AI 연결이 없어요. <Link href="/me#ai">내 정보 &gt; AI 연결</Link>에서 관리자 API 키를 넣으면 쓸 수 있어요.</span></div>;
  return (
    <div className="aim">
      <section className="aim-ask admin-box">
        <label className="field"><span>부탁 <small className="hint">{aiName}</small></span>
          <textarea rows={3} maxLength={1000} value={prompt} placeholder="예: 광고나 홍보로 보이는 댓글만 모아줘" onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && prompt.trim().length >= 4 && !busy) { e.preventDefault(); run(); } }} />
        </label>
        <div className="aim-ex">{EXAMPLES.map((x) => <button key={x} type="button" className="btn quiet" onClick={() => setPrompt(x)}>{x}</button>)}</div>
        <div className="aim-opts">
          <span className="hint">찾을 곳</span>
          {(["post", "bpost", "comment"] as const).map((k) => <label key={k} className="check"><input type="checkbox" checked={scope.has(k)} onChange={(e) => setScope((s) => { const n = new Set(s); if (e.target.checked) n.add(k); else n.delete(k); return n; })} />{KIND[k]}</label>)}
          <select value={days} aria-label="기간" onChange={(e) => setDays(Number(e.target.value))}><option value={0}>전체 기간</option><option value={7}>최근 7일</option><option value={30}>최근 30일</option><option value={90}>최근 90일</option><option value={365}>최근 1년</option></select>
          <button type="button" className="btn solid" disabled={!!busy || prompt.trim().length < 4 || !scope.size} onClick={run}>{busy === "run" ? "고르는 중…" : "AI에게 맡기기"}</button>
        </div>
      </section>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      {busy === "run" && <div className="aim-wait" aria-hidden="true">{[0, 1, 2].map((i) => <span key={i} className="cai-skel" style={{ animationDelay: `${i * 120}ms` }} />)}</div>}
      {res && rows.length > 0 && (
        <section className="aim-res" aria-label="AI가 고른 것">
          <div className="aim-res-head">
            <b>{INTENT[res.intent]} · {rows.length}개</b>
            <label className="check"><input type="checkbox" checked={sel.size === rows.length} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((x) => x.id)) : new Set())} />모두 고르기</label>
            <span className="aim-acts">
              <button type="button" className="btn quiet" onClick={copy}>목록 복사</button>
              {selPosts > 0 && <button type="button" className="btn" disabled={!!busy} onClick={() => setConfirm("unpublish")}>블로그 글 {selPosts}개 비공개</button>}
              <button type="button" className="btn danger" disabled={!!busy || !sel.size} onClick={() => setConfirm("delete")}>고른 {sel.size}개 지우기</button>
            </span>
          </div>
          {confirm && (
            <div className="inline-confirm" role="group" aria-label="확인">
              <span>{confirm === "delete" ? <><b>{sel.size}개</b>를 지울까요? 지운 글과 댓글은 되돌릴 수 없어요. 블로그 글을 지우면 그 글의 댓글도 함께 지워져요.</> : <>블로그 글 <b>{selPosts}개</b>를 임시 글로 돌릴까요? 글 목록에서 다시 발행할 수 있어요.</>}</span>
              <button type="button" className={`btn ${confirm === "delete" ? "danger" : "solid"}`} disabled={!!busy} autoFocus onClick={() => apply(confirm)}>{busy === "apply" ? "처리하는 중…" : confirm === "delete" ? "지우기" : "비공개로"}</button>
              <button type="button" className="btn quiet" onClick={() => setConfirm("")}>취소</button>
            </div>
          )}
          <ul className="aim-list">
            {rows.map(({ id, reason, c }) => (
              <li key={id} className={sel.has(id) ? "sel" : ""}>
                <input type="checkbox" checked={sel.has(id)} aria-label={`${c!.title} 고르기`} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(id); else n.delete(id); return n; })} />
                <div className="aim-item">
                  <span className="aim-meta"><span className="aim-kind">{KIND[c!.kind]}</span>{c!.where} · {c!.who} · <span className="num">{c!.at}</span>{c!.stats ? ` · ${c!.stats}` : ""}</span>
                  <Link href={c!.href} target="_blank"><b>{c!.title}</b></Link>
                  <span className="aim-text">{c!.text}</span>
                  <span className="aim-why">AI가 고른 이유: {reason}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
