"use client";

import Link from "next/link";
import { useState } from "react";
import { useT } from "@/i18n/client";

type Poll = { options: string[]; multi: boolean; endsAt?: string };

/* 게시판 글의 투표. 투표했거나, 끝났거나, 투표할 수 없으면 결과를 보여 준다 */
export function PollBox({ board, no, poll, votes: initVotes, voters: initVoters, mine: initMine, canVote, loginHref, endsLabel, ended }: {
  board: string; no: number; poll: Poll; ended: boolean; votes: Record<string, number>; voters: number; mine: number[] | null; canVote: boolean; loginHref: string | null; endsLabel: string | null;
}) {
  const t = useT("public");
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
    const j = await r.json().catch(() => ({ error: t("follow.couldntReadTheServer") }));
    setBusy(false);
    if (!r.ok) { setErr(j.error); return; }
    setVotes(j.votes); setVoters(j.voters); setMine(j.mine);
  };
  return (
    <section className="poll" aria-label={t("boardForm.poll")}>
      <div className="poll-head"><b>{t("boardForm.poll")}</b><span className="hint">{poll.multi ? t("pollBox.youCanChooseSeveral") : t("pollBox.youCanChooseOne")} · {voters}{t("pollBox.voted")}{endsLabel ? ` · ${ended ? t("pollBox.closed") : t("pollBox.until", { endsLabel })}` : ""}</span></div>
      <ul className="poll-opts">
        {poll.options.map((o, i) => {
          const n = votes[String(i)] ?? 0, pct = total ? Math.round((n / total) * 100) : 0, chosen = mine?.includes(i);
          return (
            <li key={i}>
              {showResult ? (
                <div className={`poll-bar${chosen ? " mine" : ""}`} style={{ ["--p" as string]: `${pct}%` }}>
                  <span>{o}{chosen && <em> {t("pollBox.myChoice")}</em>}</span><span className="num">{pct}% · {n}</span>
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
      {!showResult && <button type="button" className="btn solid" disabled={busy || !pick.length} onClick={vote}>{busy ? t("pollBox.voting") : t("pollBox.vote")}</button>}
      {showResult && !mine && !ended && (loginHref ? <p className="hint"><Link href={loginHref}>{t("shell.login")}</Link>{t("pollBox.toVote")}</p> : !canVote ? <p className="hint">{t("pollBox.youCanVoteIf")}</p> : null)}
      {err && <p className="err" role="alert">{err}</p>}
    </section>
  );
}
