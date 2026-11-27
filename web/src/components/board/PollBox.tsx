"use client";

import Link from "next/link";
import { useState } from "react";

type Poll = { options: string[]; multi: boolean; endsAt?: string };

/* 게시판 글의 투표. 투표했거나, 끝났거나, 투표할 수 없으면 결과를 보여 준다 */
export function PollBox({ board, no, poll, votes: initVotes, voters: initVoters, mine: initMine, canVote, loginHref, endsLabel, ended }: {
  board: string; no: number; poll: Poll; ended: boolean; votes: Record<string, number>; voters: number; mine: number[] | null; canVote: boolean; loginHref: string | null; endsLabel: string | null;
}) {
  const [votes, setVotes] = useState(initVotes);
  const [voters, setVoters] = useState(initVoters);
  const [mine, setMine] = useState(initMine);
  const [pick, setPick] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const showResult = !!mine || ended || !canVote;
  const total = Object.values(votes).reduce((a, b) => a + b, 0);
  const vote = async () => {
    setBusy(true); setErr("");
    const r = await fetch("/api/boards/poll", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ board, no, choices: pick }) });
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    setBusy(false);
    if (!r.ok) { setErr(j.error); return; }
    setVotes(j.votes); setVoters(j.voters); setMine(j.mine);
  };
  return (
    <section className="poll" aria-label="투표">
      <div className="poll-head"><b>투표</b><span className="hint">{poll.multi ? "여러 개 고를 수 있어요" : "하나만 고를 수 있어요"} · {voters}명 참여{endsLabel ? ` · ${ended ? "끝남" : `${endsLabel}까지`}` : ""}</span></div>
      <ul className="poll-opts">
        {poll.options.map((o, i) => {
          const n = votes[String(i)] ?? 0, pct = total ? Math.round((n / total) * 100) : 0, chosen = mine?.includes(i);
          return (
            <li key={i}>
              {showResult ? (
                <div className={`poll-bar${chosen ? " mine" : ""}`} style={{ ["--p" as string]: `${pct}%` }}>
                  <span>{o}{chosen && <em> · 내 선택</em>}</span><span className="num">{pct}% · {n}</span>
                </div>
              ) : (
                <label className="check poll-pick">
                  <input type={poll.multi ? "checkbox" : "radio"} name={`poll-${board}-${no}`} checked={pick.includes(i)} onChange={(e) => setPick(poll.multi ? (e.target.checked ? [...pick, i] : pick.filter((x) => x !== i)) : [i])} />{o}
                </label>
              )}
            </li>
          );
        })}
      </ul>
      {!showResult && <button type="button" className="btn solid" disabled={busy || !pick.length} onClick={vote}>{busy ? "내는 중…" : "투표하기"}</button>}
      {showResult && !mine && !ended && (loginHref ? <p className="hint"><Link href={loginHref}>로그인</Link>하면 투표할 수 있어요.</p> : !canVote ? <p className="hint">이 게시판에 댓글을 쓸 수 있는 등급이면 투표할 수 있어요.</p> : null)}
      {err && <p className="err" role="alert">{err}</p>}
    </section>
  );
}
