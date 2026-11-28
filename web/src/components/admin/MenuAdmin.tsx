"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "../Icon";
import { tNow, useT } from "@/i18n/client";

export type CatRow = { id: string; name: string; parent?: string; parentName?: string; count: number; last?: string; archivedAt?: string; viaParent: boolean };
export type MenuRow = { key: string; show: boolean; kids?: "always" | "active"; label: string; kind: string; kidNames: string[] };

async function send(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: tNow("admin", "common.badResponse") })) as Promise<{ ok?: boolean; error?: string }>;
}

/* 메뉴·카테고리 관리: 이름 바꾸기, 아카이브, 새 카테고리, 메뉴 순서·보이기·하위 메뉴 펼침 */
export function MenuAdmin({ cats, menu: initialMenu, tops }: { cats: CatRow[]; menu: MenuRow[]; tops: { id: string; name: string }[] }) {
  const tt = useT("admin");
  const router = useRouter();
  const [menu, setMenu] = useState(initialMenu);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [nc, setNc] = useState({ name: "", id: "", parent: "", view: "gallery" as "gallery" | "list" });
  const done = (r: { error?: string }, ok: string) => { setMsg(r.error ? { text: r.error, err: true } : { text: ok }); if (!r.error) router.refresh(); };

  const saveMenu = async (next: MenuRow[], ok: string) => {
    setMenu(next);
    done(await send("/api/admin/menu", { items: next.map(({ key, show, kids }) => ({ key, show, kids })) }), ok);
  };
  const move = (i: number, d: number) => { const n = [...menu]; [n[i], n[i + d]] = [n[i + d], n[i]]; saveMenu(n, tt("menuAdmin.changedTheMenuOrder")); };

  return (
    <>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      <section className="admin-box">
      <h2>{tt("adminMenu.category")}</h2>
      <div className="atable-wrap"><table className="atable">
        <thead><tr><th>{tt("adminMenu.category")}</th><th>{tt("menuAdmin.parent")}</th><th className="r">{tt("admin.posts")}</th><th className="r">{tt("menuAdmin.lastPost")}</th><th>{tt("admin.status")}</th><th className="r"><span hidden>{tt("menuAdmin.actions")}</span></th></tr></thead>
        <tbody>
          {cats.map((c) => (
            <tr key={c.id}>
              <td><input type="text" className="rename" defaultValue={c.name} maxLength={20} aria-label={tt("menuAdmin.rename", { name: c.name })}
                onBlur={async (e) => { const v = e.target.value.trim(); if (v === c.name) return; if (!v) { e.target.value = c.name; return; } done(await send("/api/admin/categories", { action: "rename", id: c.id, name: v }), tt("menuAdmin.renamedToTheAddress", { v, id: c.id })); }} /></td>
              <td className="muted">{c.parentName ?? "-"}</td>
              <td className="r">{c.count}</td>
              <td className="r muted">{c.last ?? "-"}</td>
              <td><span className={`state${c.archivedAt || c.viaParent ? " arch" : ""}`}>{c.archivedAt ? tt("menuAdmin.archived", { archivedAt: c.archivedAt }) : c.viaParent ? tt("menuAdmin.archivedWithParent") : tt("menuAdmin.inMenu")}</span></td>
              <td className="r"><span className="btn-row" style={{ justifyContent: "flex-end" }}>
                {confirmDel === c.id ? (
                  <>
                    <span className="hint">{tt("menuAdmin.delete", { name: c.name })}</span>
                    <button type="button" className="btn quiet" onClick={() => setConfirmDel(null)}>{tt("menuAdmin.cancel")}</button>
                    <button type="button" className="btn danger" autoFocus onClick={async () => { setConfirmDel(null); done(await send("/api/admin/categories", { action: "delete", id: c.id }), tt("menuAdmin.deletedTheCategory", { name: c.name })); }}>{tt("menuAdmin.delete2")}</button>
                  </>
                ) : (
                  <>
                    {!c.viaParent && (
                      <button type="button" className="btn quiet" onClick={async () => done(await send("/api/admin/categories", { action: c.archivedAt ? "unarchive" : "archive", id: c.id }), c.archivedAt ? tt("menuAdmin.movedBackToThe", { name: c.name }) : tt("menuAdmin.sentToTheArchive", { name: c.name }))}>
                        {c.archivedAt ? tt("menuAdmin.backToMenu") : tt("menuAdmin.sendToArchive")}
                      </button>
                    )}
                    {c.count === 0 && !cats.some((x) => x.parent === c.id) && (
                      <button type="button" className="btn quiet danger-text" onClick={() => setConfirmDel(c.id)}>{tt("menuAdmin.delete2")}</button>
                    )}
                  </>
                )}
              </span></td>
            </tr>
          ))}
        </tbody>
      </table></div>
      </section>

      <section className="admin-box">
      <h2>{tt("menuAdmin.newCategory")}</h2>
      <p className="lead">{tt("menuAdmin.useThisToCreate")}</p>
      <form className="form-grid" noValidate onSubmit={async (e) => {
        e.preventDefault();
        const r = await send("/api/admin/categories", { action: "create", ...nc, parent: nc.parent || undefined });
        done(r, tt("menuAdmin.createdTheCategory", { name: nc.name }));
        if (!r.error) setNc({ name: "", id: "", parent: "", view: "gallery" });
      }}>
        <div className="form-row">
          <label className="field"><span>{tt("menuAdmin.name")}</span><input type="text" value={nc.name} maxLength={20} placeholder={tt("menuAdmin.eGFilmPhotos")} onChange={(e) => setNc({ ...nc, name: e.target.value })} /></label>
          <label className="field"><span>{tt("adminPages.address")}</span><input type="text" value={nc.id} maxLength={64} placeholder={tt("menuAdmin.eGFilm")} onChange={(e) => setNc({ ...nc, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} /><small className="hint">{tt("menuAdmin.onlyLowercaseLettersNumbers")}</small></label>
        </div>
        <div className="form-row">
          <label className="field"><span>{tt("menuAdmin.position")}</span><select value={nc.parent} onChange={(e) => setNc({ ...nc, parent: e.target.value })}><option value="">{tt("menuAdmin.topLevelMenu")}</option>{tops.map((t) => <option key={t.id} value={t.id}>{tt("menuAdmin.under", { name: t.name })}</option>)}</select></label>
          <div className="field"><span>{tt("menuAdmin.initialView")}</span>
            <div className="seg" role="radiogroup" aria-label={tt("menuAdmin.initialView")}>
              {(["gallery", "list"] as const).map((v) => <label key={v}><input type="radio" name="ncView" checked={nc.view === v} onChange={() => setNc({ ...nc, view: v })} /><span>{v === "gallery" ? tt("menuAdmin.gallery") : tt("menuAdmin.list")}</span></label>)}
            </div>
          </div>
        </div>
        <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn solid">{tt("menuAdmin.createCategory")}</button></div>
      </form>
      </section>

      <section className="admin-box">
      <h2>{tt("menuAdmin.menuOrder")}</h2>
      <p className="lead">{tt("menuAdmin.mixCategoriesPagesAnd")}</p>
      <div className="menu-order">
        {menu.map((m, i) => (
          <div key={m.key}>
            <b>{m.label}<span className="kind">{m.kind}</span>{m.kidNames.length > 0 && <span className="kids">{m.kidNames.join(", ")}</span>}</b>
            {m.kidNames.length > 0 ? (
              <select value={m.kids === "active" ? "active" : "always"} aria-label={tt("menuAdmin.showSubmenu", { label: m.label })} onChange={(e) => saveMenu(menu.map((x, j) => (j === i ? { ...x, kids: e.target.value as "always" | "active" } : x)), tt("menuAdmin.changedHowTheSubmenu"))}>
                <option value="always">{tt("menuAdmin.alwaysShowSubmenu")}</option>
                <option value="active">{tt("menuAdmin.showOnlyWhenInside")}</option>
              </select>
            ) : <span />}
            <label className="check"><input type="checkbox" checked={m.show} onChange={(e) => saveMenu(menu.map((x, j) => (j === i ? { ...x, show: e.target.checked } : x)), e.target.checked ? tt("menuAdmin.shownInTheMenu") : tt("menuAdmin.hiddenFromTheMenu"))} />{tt("menuAdmin.show")}</label>
            <span className="updown">
              <button type="button" aria-label={tt("menuAdmin.moveUp", { label: m.label })} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" /></button>
              <button type="button" aria-label={tt("menuAdmin.moveDown", { label: m.label })} disabled={i === menu.length - 1} onClick={() => move(i, 1)}><Icon name="down" /></button>
            </span>
          </div>
        ))}
      </div>
      </section>
    </>
  );
}
