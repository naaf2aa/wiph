"use client";

import { useEffect, useRef, useState, type TextareaHTMLAttributes } from "react";
import { useT } from "@/i18n/client";
import { mentionComplete, mentionTypingRe } from "@/lib/nick";

/* @닉네임 자동 완성 textarea.
   @ 뒤 1~3글자는 "찾는 중"으로 보여 주고(2~3글자는 정확히 같은 닉네임이 있으면 바로 보여 줌), 4글자부터 앞부분이 같은 회원을 찾는다.
   ↑↓로 고르고 Enter·Tab으로 넣는다. Esc로 닫는다. */
const TOKEN = mentionTypingRe();

export function MentionArea({ value, onValue, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & { value: string; onValue: (v: string) => void }) {
  const tt = useT("public");
  const ta = useRef<HTMLTextAreaElement>(null);
  const [tok, setTok] = useState<{ q: string; start: number } | null>(null);
  const [found, setFound] = useState<{ q: string; nicks: string[] } | null>(null);
  const [sel, setSel] = useState(0);

  const readToken = (el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionStart);
    const m = TOKEN.exec(before);
    setTok(m ? { q: m[2], start: before.length - m[2].length - 1 } : null);
    setSel(0);
  };

  // 2글자부터 서버에 묻는다(조금 멈췄을 때)
  const q = tok?.q ?? "";
  const complete = mentionComplete(q);
  useEffect(() => {
    if (!complete) return;
    const t = window.setTimeout(async () => {
      const r = await fetch(`/api/users/mention?q=${encodeURIComponent(q)}`).then((x) => x.json()).catch(() => ({ nicks: [] }));
      setFound({ q, nicks: r.nicks ?? [] });
    }, 180);
    return () => window.clearTimeout(t);
  }, [q, complete]);

  const nicks = found && found.q === q ? found.nicks : [];
  const loading = !!tok && (q.length < 4 ? nicks.length === 0 : !found || found.q !== q);
  const open = !!tok;
  const pick = (nick: string) => {
    if (!tok || !ta.current) return;
    const el = ta.current, end = el.selectionStart;
    const next = `${value.slice(0, tok.start)}@${nick} ${value.slice(end)}`;
    onValue(next);
    setTok(null);
    const caret = tok.start + nick.length + 2;
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(caret, caret); });
  };

  return (
    <div className="mention-wrap">
      <textarea {...rest} ref={ta} value={value}
        onChange={(e) => { onValue(e.target.value); readToken(e.target); }}
        onClick={(e) => readToken(e.currentTarget)}
        onBlur={() => window.setTimeout(() => setTok(null), 150)}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setTok(null); return; }
          if (!nicks.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => (s + 1) % nicks.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => (s - 1 + nicks.length) % nicks.length); }
          else if ((e.key === "Enter" || e.key === "Tab") && !e.nativeEvent.isComposing) { e.preventDefault(); pick(nicks[sel] ?? nicks[0]); }
        }}
        aria-autocomplete="list" />
      {open && (
        <ul className="mention-pop" role="listbox" aria-label={tt("mentionArea.memberToMention")}>
          {nicks.map((n, i) => (
            <li key={n} role="option" aria-selected={i === sel}><button type="button" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); pick(n); }}>@{n}</button></li>
          ))}
          {loading && <li className="mention-loading" aria-live="polite"><span className="dots" aria-hidden="true"><i /><i /><i /></span>{q.length < 4 ? tt("mentionArea.searchingMembersSuggestionsAppear") : tt("mentionArea.searching")}</li>}
          {!loading && !nicks.length && <li className="mention-none">{tt("mentionArea.noMembersFound")}</li>}
        </ul>
      )}
    </div>
  );
}
