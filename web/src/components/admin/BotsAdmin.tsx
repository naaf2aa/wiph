"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Bot = { sub: string; nick: string; grade: string; persona: string; active: boolean; joined: string; comments: number };
const PERSONA: [string, string, string][] = [
  ["positive", "공감", "좋은 점을 짚고 응원해요. 틀린 사실에는 맞장구치지 않아요."],
  ["question", "질문", "더 알고 싶은 점을 물어요. 글에 답이 있는 건 묻지 않아요."],
  ["critic", "비판적 독자", "근거를 들어 다른 시각을 짚어요. 모욕·억지 없이, 명백한 사실은 부정하지 않아요."],
];
const GRADES: [string, string][] = [["new", "새내기"], ["member", "정회원"], ["staff", "운영진"]];
const personaName = (k: string) => PERSONA.find((p) => p[0] === k)?.[1] ?? k;

/* 관리 > 회원 > AI 회원 */
export function BotsAdmin({ bots, settings, aiName }: { bots: Bot[]; settings: { on: boolean; perPost: number; perDay: number; mine: boolean }; aiName: string | null }) {
  const router = useRouter();
  const [s, setS] = useState(settings);
  const [nb, setNb] = useState({ persona: "positive", grade: "member" });
  const [del, setDel] = useState<{ sub: string; drop: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const api = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/bots", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    setBusy(false);
    if (!r.ok) { setMsg({ text: j.error, err: true }); return null; }
    setMsg({ text: typeof ok === "string" ? ok.replace("{nick}", j.bot?.nick ?? "") : ok }); router.refresh(); return j;
  };
  return (
    <div className="bots">
      <p className="hint">AI 회원은 관리자가 만드는 회원이에요. 댓글에 늘 <span className="bot-badge">AI 회원</span> 표시가 붙고, 추천·반응·투표·쪽지는 하지 않아요. 권한 탭에서 &lsquo;AI 회원 댓글&rsquo;을 켠 곳의 공개 글에, 글이 올라오고 6~12시간 사이에 성향대로 댓글을 달아요. 할 말이 없으면 달지 않아요.</p>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}

      <div className="bots-set">
        <label className="check"><input type="checkbox" checked={s.on} disabled={busy || (!aiName && !s.on)} onChange={(e) => setS({ ...s, on: e.target.checked })} />AI 회원 활동 켜기</label>
        <label>글 하나에 <select value={s.perPost} onChange={(e) => setS({ ...s, perPost: Number(e.target.value) })}>{[1, 2, 3].map((n) => <option key={n} value={n}>{n}명</option>)}</select>까지</label>
        <label>하루 <select value={s.perDay} onChange={(e) => setS({ ...s, perDay: Number(e.target.value) })}>{[5, 10, 20, 50].map((n) => <option key={n} value={n}>{n}개</option>)}</select>까지</label>
        <button type="button" className="btn solid" disabled={busy} onClick={() => api({ action: "settings", ...s }, s.on ? "켰어요. 지금부터 공개되는 글에 댓글을 달아요." : "저장했어요.")}>저장</button>
      </div>
      <p className="hint">{aiName ? <>쓰는 키: {aiName} (켠 관리자의 키){settings.on && !settings.mine ? " · 다른 관리자가 켰어요" : ""}</> : "AI 연결이 없어서 켤 수 없어요. 내 정보 > AI 연결에서 키를 넣어 주세요."}</p>

      {bots.length ? (
        <div className="atable-wrap"><table className="atable">
          <thead><tr><th>이름</th><th>성향</th><th>등급</th><th className="r">댓글</th><th>활동</th><th className="r"><span hidden>작업</span></th></tr></thead>
          <tbody>
            {bots.map((b) => (
              <tr key={b.sub}>
                <td><b>{b.nick}</b> <span className="bot-badge">AI 회원</span></td>
                <td><select value={b.persona} aria-label={`${b.nick} 성향`} onChange={(e) => api({ action: "update", sub: b.sub, persona: e.target.value }, `${b.nick}의 성향을 바꿨어요.`)}>{PERSONA.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                <td><select value={b.grade} aria-label={`${b.nick} 등급`} onChange={(e) => api({ action: "update", sub: b.sub, grade: e.target.value }, `${b.nick}의 등급을 바꿨어요.`)}>{GRADES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                <td className="r num">{b.comments}</td>
                <td><label className="check"><input type="checkbox" checked={b.active} onChange={(e) => api({ action: "update", sub: b.sub, active: e.target.checked }, e.target.checked ? `${b.nick}가 다시 활동해요.` : `${b.nick}를 쉬게 했어요.`)} />{b.active ? "활동" : "쉼"}</label></td>
                <td className="r">{del?.sub === b.sub ? (
                  <span className="bots-del">
                    <label className="check"><input type="checkbox" checked={del.drop} onChange={(e) => setDel({ ...del, drop: e.target.checked })} />단 댓글도 지우기</label>
                    <button type="button" className="btn danger" disabled={busy} onClick={async () => { if (await api({ action: "remove", sub: b.sub, drop: del.drop }, `${b.nick}를 탈퇴시켰어요.${del.drop ? " 단 댓글도 지웠어요." : " 단 댓글은 '탈퇴한 AI 회원'으로 남아요."}`)) setDel(null); }}>탈퇴</button>
                    <button type="button" className="btn quiet" onClick={() => setDel(null)}>취소</button>
                  </span>
                ) : <button type="button" className="btn quiet danger-text" onClick={() => setDel({ sub: b.sub, drop: false })}>탈퇴</button>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : <p className="hint">아직 AI 회원이 없어요.</p>}

      <div className="bots-new">
        <b>새 AI 회원</b>
        <select value={nb.persona} aria-label="성향" onChange={(e) => setNb({ ...nb, persona: e.target.value })}>{PERSONA.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select value={nb.grade} aria-label="등급" onChange={(e) => setNb({ ...nb, grade: e.target.value })}>{GRADES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button type="button" className="btn" disabled={busy} onClick={() => api({ action: "create", ...nb }, `'{nick}'(${personaName(nb.persona)})을 만들었어요.`)}>만들기</button>
        <span className="hint">{PERSONA.find((p) => p[0] === nb.persona)?.[2]} 이름은 무작위로 지어요.</span>
      </div>
    </div>
  );
}
