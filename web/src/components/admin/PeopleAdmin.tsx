"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

async function send(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." })) as Promise<{ ok?: boolean; error?: string }>;
}

export type MemberRow = { sub: string; nick: string; email?: string; grade: string; gradeName: string; joined: string; joinedIso: string; otp: string; otpOn: boolean; block: string; blockLabel: string; blocked: boolean; comments: number };
const BLOCKS: [string, string][] = [["", "정지 안 함"], ["1", "1일 정지"], ["7", "7일 정지"], ["30", "30일 정지"], ["forever", "영구 차단"]];
const GRADE_OPTS: [string, string][] = [["staff", "운영진"], ["member", "정회원"], ["new", "새내기"]];

/* 회원 표: 찾기(닉네임·메일), 등급·상태로 거르기, 정렬, 여러 명 골라 등급 바꾸기·정지 */
export function MembersAdmin({ rows, isAdmin }: { rows: MemberRow[]; isAdmin: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState("all");
  const [state, setState] = useState("all");
  const [sort, setSort] = useState<"joined" | "comments" | "nick">("joined");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState({ kind: "grade", value: "member" });
  const [busy, setBusy] = useState(false);
  const act = async (sub: string, action: string, value: string, ok: string) => {
    const r = await send("/api/admin/members", { sub, action, value });
    setMsg(r.error ? { text: r.error, err: true } : { text: ok }); if (!r.error) router.refresh();
  };
  const shown = rows
    .filter((m) => (grade === "all" || m.grade === grade) && (state === "all" || (state === "blocked" ? m.blocked : state === "otp" ? !m.otpOn : !m.blocked))
      && (!q.trim() || `${m.nick} ${m.email ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => sort === "nick" ? a.nick.localeCompare(b.nick, "ko") : sort === "comments" ? b.comments - a.comments : b.joinedIso.localeCompare(a.joinedIso));
  const pickable = shown.filter((m) => m.grade !== "admin");
  const allOn = pickable.length > 0 && pickable.every((m) => sel.has(m.sub));
  const runBulk = async () => {
    if (!sel.size) return;
    setBusy(true); setMsg(null);
    const r = await send("/api/admin/members", { subs: [...sel], action: bulk.kind, value: bulk.value });
    setBusy(false);
    const done = (r as { done?: number }).done ?? 0, failed = (r as { failed?: string[] }).failed ?? [];
    setMsg(r.error ? { text: r.error, err: true } : { text: `${done}명을 바꿨어요.${failed.length ? ` 바꾸지 못한 회원: ${failed.join(", ")}` : ""}`, err: failed.length > 0 });
    if (!r.error) { setSel(new Set()); router.refresh(); }
  };
  return (
    <>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      <div className="mem-tools">
        <input type="search" value={q} placeholder="닉네임이나 메일로 찾기" aria-label="회원 찾기" onChange={(e) => setQ(e.target.value)} />
        <select value={grade} aria-label="등급" onChange={(e) => setGrade(e.target.value)}><option value="all">모든 등급</option><option value="admin">관리자</option>{GRADE_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select value={state} aria-label="상태" onChange={(e) => setState(e.target.value)}><option value="all">모든 상태</option><option value="ok">정상</option><option value="blocked">정지·차단</option><option value="otp">OTP 안 함</option></select>
        <select value={sort} aria-label="정렬" onChange={(e) => setSort(e.target.value as typeof sort)}><option value="joined">최근 가입 순</option><option value="comments">댓글 많은 순</option><option value="nick">닉네임 순</option></select>
        <span className="hint num">{shown.length}명</span>
      </div>
      {sel.size > 0 && (
        <div className="mem-bulk" role="group" aria-label="고른 회원 한 번에 바꾸기">
          <b className="num">{sel.size}명 골랐어요</b>
          <select value={bulk.kind} aria-label="바꿀 것" onChange={(e) => setBulk({ kind: e.target.value, value: e.target.value === "grade" ? "member" : "7" })}>
            {isAdmin && <option value="grade">등급 바꾸기</option>}<option value="block">정지·차단</option>
          </select>
          <select value={bulk.value} aria-label="값" onChange={(e) => setBulk({ ...bulk, value: e.target.value })}>
            {(bulk.kind === "grade" ? GRADE_OPTS : BLOCKS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button type="button" className="btn solid" disabled={busy} onClick={runBulk}>{busy ? "바꾸는 중…" : "적용"}</button>
          <button type="button" className="btn quiet" onClick={() => setSel(new Set())}>고르기 풀기</button>
        </div>
      )}
      <div className="atable-wrap"><table className="atable">
        <thead><tr>
          <th><input type="checkbox" checked={allOn} aria-label="보이는 회원 모두 고르기" onChange={(e) => setSel(e.target.checked ? new Set(pickable.map((m) => m.sub)) : new Set())} /></th>
          <th>닉네임</th><th>등급</th><th>가입일</th><th className="r">댓글</th><th>OTP</th><th>상태</th><th>정지·차단</th>
        </tr></thead>
        <tbody>
          {shown.map((m) => (
            <tr key={m.sub} className={sel.has(m.sub) ? "sel" : ""}>
              <td>{m.grade !== "admin" && <input type="checkbox" checked={sel.has(m.sub)} aria-label={`${m.nick} 고르기`} onChange={(e) => setSel((x) => { const n = new Set(x); if (e.target.checked) n.add(m.sub); else n.delete(m.sub); return n; })} />}</td>
              <td><b>{m.nick}</b>{m.email && isAdmin && <><br /><span className="hint mem-mail">{m.email}</span></>}</td>
              <td>{m.grade === "admin" || !isAdmin ? m.gradeName : (
                <select value={m.grade} aria-label={`${m.nick} 등급`} onChange={(e) => act(m.sub, "grade", e.target.value, `${m.nick} 님의 등급을 바꿨어요.`)}>
                  {GRADE_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              )}</td>
              <td className="muted num">{m.joined}</td>
              <td className="r num">{m.comments}</td>
              <td><span className={`state${m.otpOn ? "" : " blocked"}`}>{m.otp}</span>{isAdmin && m.otpOn && m.grade !== "admin" && <> <button type="button" className="linkish" onClick={() => act(m.sub, "otpReset", "", `${m.nick} 님의 OTP를 초기화했어요. 다시 설정해야 해요.`)}>초기화</button></>}</td>
              <td><span className={`state${m.blocked ? " blocked" : ""}`}>{m.blockLabel}</span></td>
              <td>{m.grade === "admin" ? "" : (
                <select value={m.block} aria-label={`${m.nick} 정지·차단`} onChange={(e) => act(m.sub, "block", e.target.value, e.target.value ? `${m.nick} 님을 정지했어요.` : `${m.nick} 님의 정지를 풀었어요.`)}>
                  {BLOCKS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              )}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {!shown.length && <p className="hint">맞는 회원이 없어요.</p>}
    </>
  );
}

export type ReportItem = { pk: string; sk: string; at: string; reason: string; memo: string; reporter: string; kind: string; tpk: string; csk?: string; href: string; text: string | null; author: string };

export function ReportsAdmin({ rows }: { rows: ReportItem[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const act = async (r: ReportItem, action: "keep" | "remove") => {
    const res = await send("/api/admin/reports", { pk: r.pk, sk: r.sk, action, tpk: r.tpk, csk: r.csk });
    setMsg(res.error ? { text: res.error, err: true } : { text: action === "remove" ? "댓글을 지우고 신고를 닫았어요." : "문제없음으로 닫았어요." }); if (!res.error) router.refresh();
  };
  if (!rows.length) return <div className="empty"><span>처리할 신고가 없어요.</span></div>;
  return (
    <>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      <div className="notice-list">
        {rows.map((r) => (
          <div key={r.sk} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
            <span>
              <span className="scope">{r.reason}</span> <span className="hint">{r.at} · 신고 {r.reporter} · 작성 {r.author}</span><br />
              {r.text === null ? <span className="hint">이미 지워진 댓글이에요.</span> : <>&ldquo;{r.text}&rdquo;</>}
              {r.memo && <><br /><span className="hint">메모: {r.memo}</span></>}
              <br /><Link className="tool-link" href={r.href}>글 보기</Link>
            </span>
            <span className="btn-row">
              <button type="button" className="btn quiet" onClick={() => act(r, "keep")}>문제없음</button>
              {r.kind === "comment" && r.text !== null && <button type="button" className="btn danger" onClick={() => act(r, "remove")}>댓글 지우기</button>}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
