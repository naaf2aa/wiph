"use client";

import Link from "next/link";
import { useState } from "react";
import { REACTIONS, type ReactionId } from "@/lib/reaction-kinds";
import type { CTarget } from "./Comments";
import { useT } from "@/i18n/client";

/* 글 반응 줄: 👍 ❤️ 😮 🤔 🙏. 하나만 고를 수 있고, 다시 누르면 취소 */
export function Reactions({ target, counts: initCounts, mine: initMine, loggedIn, loginHref }: { target: CTarget; counts: Record<string, number>; mine: ReactionId | null; loggedIn: boolean; loginHref: string }) {
  const t = useT("public");
  const [counts, setCounts] = useState(initCounts);
  const [mine, setMine] = useState(initMine);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const press = async (e: ReactionId) => {
    if (busy) return;
    setBusy(true); setMsg("");
    const r = await fetch("/api/reactions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ target, e }) });
    const j = await r.json().catch(() => ({ error: t("follow.couldntReadTheServer") }));
    setBusy(false);
    if (!r.ok) { setMsg(j.error); return; }
    setMine(j.mine); setCounts(j.counts);
  };
  return (
    <div className="reacts" role="group" aria-label={t("reactions.reactToThisPost")}>
      {REACTIONS.map(([k, emoji]) => {
        const label = t(`reaction.${k}`);
        const n = counts[k] ?? 0, on = mine === k;
        const inner = <><span aria-hidden="true">{emoji}</span>{n > 0 && <span className="num">{n}</span>}</>;
        return loggedIn
          ? <button key={k} type="button" className={`react${on ? " on" : ""}`} aria-pressed={on} aria-label={`${label} ${n}`} title={label} disabled={busy} onClick={() => press(k)}>{inner}</button>
          : <Link key={k} className="react" href={loginHref} aria-label={t("reactions.logInToReact", { label, n })} title={t("reactions.logInToReact2", { label })}>{inner}</Link>;
      })}
      {msg && <span className="hint" role="status">{msg}</span>}
    </div>
  );
}
