"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { tNow, useT } from "@/i18n/client";

async function send(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: tNow("admin", "common.badResponse") })) as Promise<{ ok?: boolean; error?: string }>;
}

export type MemberRow = { sub: string; nick: string; email?: string; grade: string; gradeName: string; joined: string; joinedIso: string; otp: string; otpOn: boolean; block: string; blockLabel: string; blocked: boolean; comments: number };
type TA = ReturnType<typeof useT<"admin">>;
type TP = ReturnType<typeof useT<"public">>;
const blocks = (t: TA): [string, string][] => [["", t("block.notSuspended")], ["1", t("block.days", { n: 1 })], ["7", t("block.days", { n: 7 })], ["30", t("block.days", { n: 30 })], ["forever", t("block.forever")]];
const gradeOpts = (tp: TP): [string, string][] => (["staff", "member", "new"] as const).map((g) => [g, tp(`grade.${g}`)]);

/* 회원 표: 찾기(닉네임·메일), 등급·상태로 거르기, 정렬, 여러 명 골라 등급 바꾸기·정지 */
export function MembersAdmin({ rows, isAdmin }: { rows: MemberRow[]; isAdmin: boolean }) {
  const t = useT("admin");
  const tp = useT("public");
  const BLOCKS = blocks(t), GRADE_OPTS = gradeOpts(tp);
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
    setMsg(r.error ? { text: r.error, err: true } : { text: `${t("people.changedN", { n: done })}${failed.length ? t("peopleAdmin.couldntChange", { v: failed.join(", ") }) : ""}`, err: failed.length > 0 });
    if (!r.error) { setSel(new Set()); router.refresh(); }
  };
  return (
    <>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      <div className="mem-tools">
        <input type="search" value={q} placeholder={t("peopleAdmin.searchByNicknameOr")} aria-label={t("peopleAdmin.findMembers")} onChange={(e) => setQ(e.target.value)} />
        <select value={grade} aria-label={t("botsAdmin.grade")} onChange={(e) => setGrade(e.target.value)}><option value="all">{t("peopleAdmin.allGrades")}</option><option value="admin">{t("peopleAdmin.admin")}</option>{GRADE_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select value={state} aria-label={t("admin.status")} onChange={(e) => setState(e.target.value)}><option value="all">{t("peopleAdmin.allStatuses")}</option><option value="ok">{t("block.none")}</option><option value="blocked">{t("peopleAdmin.suspendedOrBanned")}</option><option value="otp">{t("peopleAdmin.noOtp")}</option></select>
        <select value={sort} aria-label={t("peopleAdmin.sort")} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="joined">{t("peopleAdmin.newestFirst")}</option><option value="comments">{t("peopleAdmin.mostComments")}</option><option value="nick">{t("peopleAdmin.byNickname")}</option></select>
        <span className="hint num">{t("botsAdmin.text", { n: shown.length })}</span>
      </div>
      {sel.size > 0 && (
        <div className="mem-bulk" role="group" aria-label={t("peopleAdmin.changeSelectedMembersAt")}>
          <b className="num">{t("peopleAdmin.selected", { n: sel.size })}</b>
          <select value={bulk.kind} aria-label={t("peopleAdmin.whatToChange")} onChange={(e) => setBulk({ kind: e.target.value, value: e.target.value === "grade" ? "member" : "7" })}>
            {isAdmin && <option value="grade">{t("peopleAdmin.changeGrade")}</option>}<option value="block">{t("peopleAdmin.suspendedOrBanned")}</option>
          </select>
          <select value={bulk.value} aria-label={t("domainAdmin.value")} onChange={(e) => setBulk({ ...bulk, value: e.target.value })}>
            {(bulk.kind === "grade" ? GRADE_OPTS : BLOCKS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button type="button" className="btn solid" disabled={busy} onClick={runBulk}>{busy ? t("peopleAdmin.changing") : t("tSkinAdmin.apply")}</button>
          <button type="button" className="btn quiet" onClick={() => setSel(new Set())}>{t("peopleAdmin.clearSelection")}</button>
        </div>
      )}
      <div className="atable-wrap"><table className="atable">
        <thead><tr>
          <th><input type="checkbox" checked={allOn} aria-label={t("peopleAdmin.selectAllVisibleMembers")} onChange={(e) => setSel(e.target.checked ? new Set(pickable.map((m) => m.sub)) : new Set())} /></th>
          <th>{t("peopleAdmin.nickname")}</th><th>{t("botsAdmin.grade")}</th><th>{t("peopleAdmin.joined")}</th><th className="r">{t("access.col.comment")}</th><th>OTP</th><th>{t("admin.status")}</th><th>{t("peopleAdmin.suspendedOrBanned")}</th>
        </tr></thead>
        <tbody>
          {shown.map((m) => (
            <tr key={m.sub} className={sel.has(m.sub) ? "sel" : ""}>
              <td>{m.grade !== "admin" && <input type="checkbox" checked={sel.has(m.sub)} aria-label={t("peopleAdmin.select", { nick: m.nick })} onChange={(e) => setSel((x) => { const n = new Set(x); if (e.target.checked) n.add(m.sub); else n.delete(m.sub); return n; })} />}</td>
              <td><b>{m.nick}</b>{m.email && isAdmin && <><br /><span className="hint mem-mail">{m.email}</span></>}</td>
              <td>{m.grade === "admin" || !isAdmin ? m.gradeName : (
                <select value={m.grade} aria-label={t("botsAdmin.grade2", { nick: m.nick })} onChange={(e) => act(m.sub, "grade", e.target.value, t("peopleAdmin.changedSGrade", { nick: m.nick }))}>
                  {GRADE_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              )}</td>
              <td className="muted num">{m.joined}</td>
              <td className="r num">{m.comments}</td>
              <td><span className={`state${m.otpOn ? "" : " blocked"}`}>{m.otp}</span>{isAdmin && m.otpOn && m.grade !== "admin" && <> <button type="button" className="linkish" onClick={() => act(m.sub, "otpReset", "", t("peopleAdmin.resetSOtpThey", { nick: m.nick }))}>{t("peopleAdmin.reset")}</button></>}</td>
              <td><span className={`state${m.blocked ? " blocked" : ""}`}>{m.blockLabel}</span></td>
              <td>{m.grade === "admin" ? "" : (
                <select value={m.block} aria-label={t("peopleAdmin.suspendOrBan", { nick: m.nick })} onChange={(e) => act(m.sub, "block", e.target.value, e.target.value ? t("peopleAdmin.suspended", { nick: m.nick }) : t("peopleAdmin.liftedSSuspension", { nick: m.nick }))}>
                  {BLOCKS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              )}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {!shown.length && <p className="hint">{t("peopleAdmin.noMatchingMembers")}</p>}
    </>
  );
}

export type ReportItem = { pk: string; sk: string; at: string; reason: string; memo: string; reporter: string; kind: string; tpk: string; csk?: string; href: string; text: string | null; author: string };

export function ReportsAdmin({ rows }: { rows: ReportItem[] }) {
  const t = useT("admin");
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const act = async (r: ReportItem, action: "keep" | "remove") => {
    const res = await send("/api/admin/reports", { pk: r.pk, sk: r.sk, action, tpk: r.tpk, csk: r.csk });
    setMsg(res.error ? { text: res.error, err: true } : { text: action === "remove" ? t("peopleAdmin.deletedTheCommentAnd") : t("peopleAdmin.closedAsNoProblem") }); if (!res.error) router.refresh();
  };
  if (!rows.length) return <div className="empty"><span>{t("peopleAdmin.noReportsToHandle")}</span></div>;
  return (
    <>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      <div className="notice-list">
        {rows.map((r) => (
          <div key={r.sk} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
            <span>
              <span className="scope">{r.reason}</span> <span className="hint">{t("peopleAdmin.reportedByWrittenBy", { at: r.at, reporter: r.reporter, author: r.author })}</span><br />
              {r.text === null ? <span className="hint">{t("peopleAdmin.thisCommentWasAlready")}</span> : <>&ldquo;{r.text}&rdquo;</>}
              {r.memo && <><br /><span className="hint">{t("peopleAdmin.note", { memo: r.memo })}</span></>}
              <br /><Link className="tool-link" href={r.href}>{t("peopleAdmin.viewPost")}</Link>
            </span>
            <span className="btn-row">
              <button type="button" className="btn quiet" onClick={() => act(r, "keep")}>{t("peopleAdmin.noProblem")}</button>
              {r.kind === "comment" && r.text !== null && <button type="button" className="btn danger" onClick={() => act(r, "remove")}>{t("peopleAdmin.deleteComment")}</button>}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
