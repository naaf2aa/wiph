"use client";

import { BOARD_KINDS, type BoardKind } from "@/lib/board-kind";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { tNow, useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

type B = { id: string; name: string; desc: string; write: string; secret: boolean; files: boolean; menu: boolean; count: number; last: number; group: string; kind: BoardKind };
type G = { id: string; label: string };
const GRADES = ["new", "member", "staff", "admin"] as const;

async function send(url: string, method: string, body: unknown) {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: tNow("admin", "common.badResponse") })) as Promise<{ ok?: boolean; error?: string }>;
}

/* 게시판 만들기·설정, 메뉴 묶음 이름. 공지는 관리 > 공지, 읽기·쓰기·AI 권한은 관리 > 권한 */
export function BoardsAdmin({ boards, isAdmin, groupLabel, groups }: { boards: B[]; isAdmin: boolean; groupLabel: string; groups: G[] }) {
  const t = useT("admin");
  const tp = useT("public");
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [nb, setNb] = useState({ name: "", id: "", desc: "", write: "member", secret: false, files: true, menu: true, kind: "list" as BoardKind });
  const [del, setDel] = useState<{ id: string; typed: string } | null>(null);
  const done = (r: { error?: string }, ok: string) => { setMsg(r.error ? { text: r.error, err: true } : { text: ok }); if (!r.error) router.refresh(); return !r.error; };
  const upd = async (id: string, f: Record<string, unknown>, ok: string) => done(await send("/api/admin/boards", "POST", { action: "update", id, ...f }), ok);
  const [label, setLabel] = useState(groupLabel);
  const [names, setNames] = useState<Record<string, string>>(Object.fromEntries(groups.map((g) => [g.id, g.label])));
  const [newGroup, setNewGroup] = useState("");
  const areaName = (gid: string) => (gid && groups.find((g) => g.id === gid)?.label) || label.trim() || t("adminBoards.boards");
  const inArea = (gid: string) => boards.filter((b) => (gid ? b.group === gid : !b.group || !groups.some((g) => g.id === b.group))).length;
  const api = (body: Record<string, unknown>) => send("/api/admin/boards", "POST", body);
  return (
    <>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      {isAdmin && (
        <section className="admin-box">
          <h2>{t("adminMenu.boardArea")}</h2>
          <p className="hint">{t("boardsAdmin.eachAreaGetsOne")}</p>
          <ul className="area-list">
            <li>
              <input type="text" value={label} maxLength={12} placeholder={t("adminBoards.boards")} aria-label={t("boardsAdmin.defaultAreaName")} onChange={(e) => setLabel(e.target.value)} />
              <span className="hint">{t("boardsAdmin.defaultAreaBoards", { inArea: inArea("") })}</span>
              <button type="button" className="btn" onClick={async () => done(await api({ action: "groupLabel", label }), t("boardsAdmin.defaultRenamed", { name: label.trim() || t("adminBoards.boards") }))}>{t("boardsAdmin.saveName")}</button>
              <span aria-hidden="true" />
            </li>
            {groups.map((g) => (
              <li key={g.id}>
                <input type="text" value={names[g.id] ?? ""} maxLength={12} aria-label={t("boardsAdmin.areaName", { label: g.label })} onChange={(e) => setNames({ ...names, [g.id]: e.target.value })} />
                <span className="hint">{t("boardsAdmin.boards", { inArea: inArea(g.id) })}</span>
                <button type="button" className="btn" onClick={async () => done(await api({ action: "groupRename", group: g.id, label: names[g.id] }), t("boardsAdmin.renamedTheArea"))}>{t("boardsAdmin.saveName")}</button>
                <button type="button" className="btn quiet danger-text" disabled={inArea(g.id) > 0} title={inArea(g.id) ? t("boardsAdmin.moveItsBoardsTo") : undefined} onClick={async () => done(await api({ action: "groupDelete", group: g.id }), t("boardsAdmin.deletedTheArea", { label: g.label }))}>{t("menuAdmin.delete2")}</button>
              </li>
            ))}
          </ul>
          <form className="area-add" noValidate onSubmit={async (e) => { e.preventDefault(); if (done(await api({ action: "groupAdd", label: newGroup }), t("boardsAdmin.createdTheAreaMove", { v: newGroup.trim() }))) setNewGroup(""); }}>
            <input type="text" value={newGroup} maxLength={12} placeholder={t("boardsAdmin.newAreaNameE")} aria-label={t("boardsAdmin.newAreaName")} onChange={(e) => setNewGroup(e.target.value)} />
            <button type="submit" className="btn solid" disabled={!newGroup.trim()}>{t("boardsAdmin.addArea")}</button>
          </form>
        </section>
      )}
      <section className="admin-box">
      <h2>{t("boardsAdmin.boardList")}</h2>
      {boards.length > 0 ? (
        <div className="atable-wrap"><table className="atable">
          <thead><tr><th>{t("adminBoards.boards")}</th><th>{t("homeAdmin.area")}</th><th>{t("domainAdmin.type")}</th><th>{t("adminPages.address")}</th><th className="r">{t("admin.posts")}</th><th className="r">{t("boardsAdmin.lastNumber")}</th><th>{t("boardsAdmin.privatePosts")}</th><th>{t("boardsAdmin.attachments")}</th><th>{t("boardsAdmin.menu")}</th>{isAdmin && <th className="r"><span hidden>{t("menuAdmin.actions")}</span></th>}</tr></thead>
          <tbody>
            {boards.map((b) => (
              <Fragment key={b.id}>
              <tr>
                <td><b>{b.name}</b></td>
                <td>{isAdmin && groups.length > 0 ? <select value={groups.some((g) => g.id === b.group) ? b.group : ""} aria-label={t("boardsAdmin.area", { name: b.name })} onChange={(e) => upd(b.id, { group: e.target.value }, t("boardsAdmin.movedToTheArea", { name: b.name, areaName: areaName(e.target.value) }))}><option value="">{label.trim() || t("adminBoards.boards")}</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select> : areaName(b.group)}</td>
                <td>{isAdmin ? <select value={b.kind} aria-label={t("boardsAdmin.type", { name: b.name })} onChange={(e) => upd(b.id, { kind: e.target.value }, t("boardsAdmin.changedToABoard", { name: b.name, v: t(`boardKind.${e.target.value as BoardKind}`) }))}>{BOARD_KINDS.map((k) => <option key={k} value={k}>{t(`boardKind.${k}`)}</option>)}</select> : BOARD_KINDS.find(([k]) => k === b.kind)?.[1]}</td>
                <td className="muted">/board/{b.id}</td><td className="r">{b.count}</td><td className="r">{b.last || "-"}</td>
                <td><label className="check"><input type="checkbox" checked={b.secret} disabled={!isAdmin} onChange={(e) => upd(b.id, { secret: e.target.checked }, t("boardsAdmin.changedThePrivatePost"))} />{t("boardsAdmin.allow")}</label></td>
                <td><label className="check"><input type="checkbox" checked={b.files} disabled={!isAdmin} onChange={(e) => upd(b.id, { files: e.target.checked }, t("boardsAdmin.changedTheAttachmentSetting"))} />{t("boardsAdmin.allow")}</label></td>
                <td><label className="check"><input type="checkbox" checked={b.menu} disabled={!isAdmin} onChange={(e) => upd(b.id, { menu: e.target.checked }, e.target.checked ? t("menuAdmin.shownInTheMenu") : t("menuAdmin.hiddenFromTheMenu"))} />{t("boardsAdmin.show")}</label></td>
                {isAdmin && <td className="r">{del?.id !== b.id && <button type="button" className="btn quiet danger-text" onClick={() => setDel({ id: b.id, typed: "" })}>{t("menuAdmin.delete2")}</button>}</td>}
              </tr>
              {del?.id === b.id && (
                <tr className="confirm-row"><td colSpan={9}>
                  <form className="inline-confirm" noValidate onSubmit={async (e) => {
                    e.preventDefault();
                    if (done(await send("/api/admin/boards", "POST", { action: "delete", id: b.id, confirm: del.typed }), t("boardsAdmin.deletedTheBoard", { name: b.name }))) setDel(null);
                  }}>
                    <span>{b.count > 0 ? <>{rich(t("boardsAdmin.postsPlusTheirComments", { n: b.count }), { b: <b>{b.name}</b> })}</> : <>{t("boardsAdmin.deleteTheBoardIt", { name: b.name })}</>}</span>
                    {b.count > 0 && <input type="text" value={del.typed} onChange={(e) => setDel({ ...del, typed: e.target.value })} aria-label={t("boardsAdmin.boardNameToConfirm")} placeholder={b.name} autoFocus style={{ maxWidth: 200 }} />}
                    <button type="submit" className="btn danger" disabled={b.count > 0 && del.typed.trim() !== b.name}>{t("menuAdmin.delete2")}</button>
                    <button type="button" className="btn quiet" onClick={() => setDel(null)}>{t("menuAdmin.cancel")}</button>
                  </form>
                </td></tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table></div>
      ) : <div className="empty"><span>{t("boardsAdmin.noBoardsYetCreate")}</span></div>}
      </section>

      {isAdmin && <section className="admin-box">
        <h2>{t("boardsAdmin.newBoard")}</h2>
        <form className="form-grid" noValidate onSubmit={async (e) => { e.preventDefault(); if (done(await send("/api/admin/boards", "POST", { action: "create", ...nb }), t("boardsAdmin.createdTheBoardIts", { name: nb.name }))) setNb({ ...nb, name: "", id: "", desc: "" }); }}>
          <div className="form-row">
            <label className="field"><span>{t("menuAdmin.name")}</span><input type="text" value={nb.name} maxLength={20} placeholder={t("boardsAdmin.eGGeneral")} onChange={(e) => setNb({ ...nb, name: e.target.value })} /></label>
            <label className="field"><span>{t("adminPages.address")}</span><input type="text" value={nb.id} maxLength={64} placeholder={t("boardsAdmin.eGFree")} onChange={(e) => setNb({ ...nb, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} /><small className="hint">{t("boardsAdmin.lowercaseLettersNumbersAnd")}</small></label>
          </div>
          <label className="field"><span>{t("apiAdminBrand.oneLineDescription")}</span><input type="text" value={nb.desc} maxLength={120} placeholder={t("boardsAdmin.eGTalkFreely")} onChange={(e) => setNb({ ...nb, desc: e.target.value })} /></label>
          <div className="form-row">
            <label className="field"><span>{t("domainAdmin.type")}</span><select value={nb.kind} onChange={(e) => setNb({ ...nb, kind: e.target.value as BoardKind })}>{BOARD_KINDS.map((k) => <option key={k} value={k}>{t(`boardKind.${k}`)}</option>)}</select><small className="hint">{t("boardsAdmin.galleryShowsTheFirst")}</small></label>
            <label className="field"><span>{t("boardsAdmin.defaultPostingGrade")}</span><select value={nb.write} onChange={(e) => setNb({ ...nb, write: e.target.value })}>{GRADES.map((v) => <option key={v} value={v}>{t("boardsAdmin.andUp", { l: tp(`grade.${v}`) })}</option>)}</select></label>
            <div className="field"><span>{t("boardsAdmin.features")}</span>
              <label className="check"><input type="checkbox" checked={nb.secret} onChange={(e) => setNb({ ...nb, secret: e.target.checked })} />{t("boardsAdmin.allowPrivatePosts")}</label>
              <label className="check"><input type="checkbox" checked={nb.files} onChange={(e) => setNb({ ...nb, files: e.target.checked })} />{t("boardsAdmin.allowPhotoAndFile")}</label>
              <label className="check"><input type="checkbox" checked={nb.menu} onChange={(e) => setNb({ ...nb, menu: e.target.checked })} />{t("menuAdmin.inMenu")}</label>
            </div>
          </div>
          <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn solid">{t("boardsAdmin.createBoard")}</button></div>
        </form>
      </section>}

    </>
  );
}
