"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/i18n/client";
import { AI_LEVELS, BOT_LEVELS, READ_LEVELS, WRITE_LEVELS, type Level, type RuleKey, type Rules } from "@/lib/access";

type Cat = { id: string; name: string; child: boolean; archived: boolean; own: Partial<Record<RuleKey, Level>>; rules: Rules };
type Board = { id: string; name: string; rules: Rules };
const COLS: { key: RuleKey; label: `access.col.${RuleKey}`; levels: Level[] }[] = [
  { key: "read", label: "access.col.read", levels: READ_LEVELS },
  { key: "write", label: "access.col.write", levels: WRITE_LEVELS },
  { key: "comment", label: "access.col.comment", levels: WRITE_LEVELS },
  { key: "aiPost", label: "access.col.aiPost", levels: AI_LEVELS },
  { key: "aiComment", label: "access.col.aiComment", levels: AI_LEVELS },
  { key: "bots", label: "access.col.bots", levels: BOT_LEVELS },
];
const levelName = (tp: ReturnType<typeof useT<"public">>, key: RuleKey, l: Level) => (key === "bots" ? tp(l === "off" ? "level.off" : "level.on") : tp(`level.${l}`));

/* 관리 > 권한: 블로그 카테고리와 게시판마다 읽기·글쓰기·댓글·글쓰기 AI·댓글 AI 등급. 바꾸면 바로 저장한다. */
export function AccessAdmin({ cats, boards }: { cats: Cat[]; boards: Board[] }) {
  const t = useT("admin");
  const tp = useT("public");
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState("");
  const save = async (kind: "cat" | "board", id: string, field: RuleKey, value: string, name: string, label: string) => {
    setBusy(`${kind}:${id}:${field}`); setMsg(null);
    const r = await fetch("/api/admin/access", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, id, field, value }) });
    const j = await r.json().catch(() => ({ error: t("common.badResponse") }));
    setBusy("");
    if (!r.ok) { setMsg({ text: j.error, err: true }); return; }
    setMsg({ text: t("access.changed", { name, label, value: value ? tp(`level.${value as Level}`) : t("accessAdmin.followParentCategory") }) }); router.refresh();
  };
  const sel = (kind: "cat" | "board", id: string, name: string, col: (typeof COLS)[number], value: Level, inherit?: { on: boolean; from: Level }) => (
    <select className={`lv lv-${inherit?.on ? "inherit" : value}`} value={inherit?.on ? "" : value} disabled={busy === `${kind}:${id}:${col.key}`} aria-label={`${name} ${t(col.label)}`}
      onChange={(e) => save(kind, id, col.key, e.target.value, name, t(col.label))}>
      {inherit && <option value="">{t("accessAdmin.followParent", { levelName: levelName(tp, col.key, inherit.from) })})</option>}
      {col.levels.map((l) => <option key={l} value={l}>{levelName(tp, col.key, l)}</option>)}
    </select>
  );
  return (
    <>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      <section className="admin-box">
      <h2>{t("accessAdmin.blog")}</h2>
      <p className="hint">{t("accessAdmin.blogPostsAreWritten")}</p>
      {cats.length ? (
        <div className="atable-wrap"><table className="atable access">
          <thead><tr><th>{t("adminMenu.category")}</th>{COLS.map((c) => <th key={c.key}>{t(c.label)}</th>)}</tr></thead>
          <tbody>
            {cats.map((c) => {
              const parent = c.child ? cats.slice(0, cats.indexOf(c)).reverse().find((x) => !x.child) : undefined;
              return (
                <tr key={c.id} className={c.archived ? "muted" : ""}>
                  <td className={c.child ? "sub" : ""}><b>{c.name}</b>{c.archived && <small className="hint"> {t("accessAdmin.archive")}</small>}</td>
                  {COLS.map((col) => (
                    <td key={col.key}>
                      {col.key === "write" || col.key === "aiPost" ? <span className="muted">{t("accessAdmin.staffAdminScreen")}</span>
                        : sel("cat", c.id, c.name, col, c.rules[col.key], c.child ? { on: !c.own[col.key], from: parent?.rules[col.key] ?? c.rules[col.key] } : undefined)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table></div>
      ) : <p className="hint">{t("accessAdmin.noCategories")}</p>}
      </section>

      <section className="admin-box">
      <h2>{t("adminBoards.boards")}</h2>
      {boards.length ? (
        <div className="atable-wrap"><table className="atable access">
          <thead><tr><th>{t("adminBoards.boards")}</th>{COLS.map((c) => <th key={c.key}>{t(c.label)}</th>)}</tr></thead>
          <tbody>
            {boards.map((b) => (
              <tr key={b.id}>
                <td><b>{b.name}</b></td>
                {COLS.map((col) => <td key={col.key}>{sel("board", b.id, b.name, col, b.rules[col.key])}</td>)}
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : <p className="hint">{t("accessAdmin.noBoardsCreateOne")}</p>}
      </section>
      <section className="admin-box">
      <h2>{t("accessAdmin.notes")}</h2>
      <ul className="access-notes hint">
        <li>{t("accessAdmin.writingAiIsWrite")}</li>
        <li>{t("accessAdmin.adminsWithoutTheirOwn")}</li>
        <li>{t("accessAdmin.postsAndCommentsWritten")}</li>
        <li>{t("accessAdmin.withAiMemberComments")}</li>
      </ul>
      </section>
    </>
  );
}
