"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AI_LEVELS, BOT_LEVELS, LEVEL_NAME, READ_LEVELS, WRITE_LEVELS, type Level, type RuleKey, type Rules } from "@/lib/access";

type Cat = { id: string; name: string; child: boolean; archived: boolean; own: Partial<Record<RuleKey, Level>>; rules: Rules };
type Board = { id: string; name: string; rules: Rules };
const COLS: { key: RuleKey; label: string; levels: Level[] }[] = [
  { key: "read", label: "읽기", levels: READ_LEVELS },
  { key: "write", label: "글쓰기", levels: WRITE_LEVELS },
  { key: "comment", label: "댓글", levels: WRITE_LEVELS },
  { key: "aiPost", label: "글쓰기 AI", levels: AI_LEVELS },
  { key: "aiComment", label: "댓글 AI", levels: AI_LEVELS },
  { key: "bots", label: "AI 회원 댓글", levels: BOT_LEVELS },
];
const levelName = (key: RuleKey, l: Level) => (key === "bots" ? (l === "off" ? "끔" : "켬") : LEVEL_NAME[l]);

/* 관리 > 권한: 블로그 카테고리와 게시판마다 읽기·글쓰기·댓글·글쓰기 AI·댓글 AI 등급. 바꾸면 바로 저장한다. */
export function AccessAdmin({ cats, boards }: { cats: Cat[]; boards: Board[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState("");
  const save = async (kind: "cat" | "board", id: string, field: RuleKey, value: string, name: string, label: string) => {
    setBusy(`${kind}:${id}:${field}`); setMsg(null);
    const r = await fetch("/api/admin/access", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, id, field, value }) });
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    setBusy("");
    if (!r.ok) { setMsg({ text: j.error, err: true }); return; }
    setMsg({ text: `${name}: ${label}을 ${value ? LEVEL_NAME[value as Level] : "상위 카테고리 따름"}으로 바꿨어요.` }); router.refresh();
  };
  const sel = (kind: "cat" | "board", id: string, name: string, col: (typeof COLS)[number], value: Level, inherit?: { on: boolean; from: Level }) => (
    <select className={`lv lv-${inherit?.on ? "inherit" : value}`} value={inherit?.on ? "" : value} disabled={busy === `${kind}:${id}:${col.key}`} aria-label={`${name} ${col.label}`}
      onChange={(e) => save(kind, id, col.key, e.target.value, name, col.label)}>
      {inherit && <option value="">상위 따름 ({levelName(col.key, inherit.from)})</option>}
      {col.levels.map((l) => <option key={l} value={l}>{levelName(col.key, l)}</option>)}
    </select>
  );
  return (
    <>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      <section className="admin-box">
      <h2>블로그</h2>
      <p className="hint">블로그 글은 관리 화면에서 운영진만 써요. 하위 카테고리는 &lsquo;상위 따름&rsquo;이면 상위 카테고리 설정을 그대로 써요.</p>
      {cats.length ? (
        <div className="atable-wrap"><table className="atable access">
          <thead><tr><th>카테고리</th>{COLS.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
          <tbody>
            {cats.map((c) => {
              const parent = c.child ? cats.slice(0, cats.indexOf(c)).reverse().find((x) => !x.child) : undefined;
              return (
                <tr key={c.id} className={c.archived ? "muted" : ""}>
                  <td className={c.child ? "sub" : ""}><b>{c.name}</b>{c.archived && <small className="hint"> · 아카이브</small>}</td>
                  {COLS.map((col) => (
                    <td key={col.key}>
                      {col.key === "write" || col.key === "aiPost" ? <span className="muted">운영진(관리 화면)</span>
                        : sel("cat", c.id, c.name, col, c.rules[col.key], c.child ? { on: !c.own[col.key], from: parent?.rules[col.key] ?? c.rules[col.key] } : undefined)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table></div>
      ) : <p className="hint">카테고리가 없어요.</p>}
      </section>

      <section className="admin-box">
      <h2>게시판</h2>
      {boards.length ? (
        <div className="atable-wrap"><table className="atable access">
          <thead><tr><th>게시판</th>{COLS.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
          <tbody>
            {boards.map((b) => (
              <tr key={b.id}>
                <td><b>{b.name}</b></td>
                {COLS.map((col) => <td key={col.key}>{sel("board", b.id, b.name, col, b.rules[col.key])}</td>)}
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : <p className="hint">게시판이 없어요. 관리 &gt; 게시판에서 만들어요.</p>}
      </section>
      <section className="admin-box">
      <h2>참고</h2>
      <ul className="access-notes hint">
        <li>글쓰기 AI는 게시판 글쓰기 화면의 &ldquo;AI로 쓰기&rdquo;, 댓글 AI는 댓글 칸의 &ldquo;AI 도우미&rdquo;예요. 댓글을 쓸 수 없는 등급은 댓글 AI도 쓸 수 없어요.</li>
        <li>관리자는 자기 API 키가 없으면 사이트 공용 키를 써요. 비밀글에는 댓글 AI를 쓸 수 없어요.</li>
        <li>AI로 쓴 글과 댓글에는 &lsquo;AI 도움&rsquo;이나 &lsquo;AI 작성&rsquo; 표시가 붙어요.</li>
        <li>AI 회원 댓글을 켜면 관리 &gt; 회원의 AI 회원이 글이 올라오고 6~12시간 뒤에 댓글을 달아요. 늘 &lsquo;AI 회원&rsquo; 표시가 붙어요.</li>
      </ul>
      </section>
    </>
  );
}
