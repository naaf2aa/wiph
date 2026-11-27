"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "../Icon";

export type CatRow = { id: string; name: string; parent?: string; parentName?: string; count: number; last?: string; archivedAt?: string; viaParent: boolean };
export type MenuRow = { key: string; show: boolean; kids?: "always" | "active"; label: string; kind: string; kidNames: string[] };

async function send(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." })) as Promise<{ ok?: boolean; error?: string }>;
}

/* 메뉴·카테고리 관리: 이름 바꾸기, 아카이브, 새 카테고리, 메뉴 순서·보이기·하위 메뉴 펼침 */
export function MenuAdmin({ cats, menu: initialMenu, tops }: { cats: CatRow[]; menu: MenuRow[]; tops: { id: string; name: string }[] }) {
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
  const move = (i: number, d: number) => { const n = [...menu]; [n[i], n[i + d]] = [n[i + d], n[i]]; saveMenu(n, "메뉴 순서를 바꿨어요."); };

  return (
    <>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      <section className="admin-box">
      <h2>카테고리</h2>
      <div className="atable-wrap"><table className="atable">
        <thead><tr><th>카테고리</th><th>상위</th><th className="r">글</th><th className="r">마지막 글</th><th>상태</th><th className="r"><span hidden>작업</span></th></tr></thead>
        <tbody>
          {cats.map((c) => (
            <tr key={c.id}>
              <td><input type="text" className="rename" defaultValue={c.name} maxLength={20} aria-label={`${c.name} 이름 바꾸기`}
                onBlur={async (e) => { const v = e.target.value.trim(); if (v === c.name) return; if (!v) { e.target.value = c.name; return; } done(await send("/api/admin/categories", { action: "rename", id: c.id, name: v }), `이름을 ${v}(으)로 바꿨어요. 주소 /category/${c.id}는 그대로예요.`); }} /></td>
              <td className="muted">{c.parentName ?? "-"}</td>
              <td className="r">{c.count}</td>
              <td className="r muted">{c.last ?? "-"}</td>
              <td><span className={`state${c.archivedAt || c.viaParent ? " arch" : ""}`}>{c.archivedAt ? `아카이브 (${c.archivedAt})` : c.viaParent ? "상위와 함께 보관" : "메뉴에 표시"}</span></td>
              <td className="r"><span className="btn-row" style={{ justifyContent: "flex-end" }}>
                {confirmDel === c.id ? (
                  <>
                    <span className="hint">{c.name}을(를) 지울까요?</span>
                    <button type="button" className="btn quiet" onClick={() => setConfirmDel(null)}>취소</button>
                    <button type="button" className="btn danger" autoFocus onClick={async () => { setConfirmDel(null); done(await send("/api/admin/categories", { action: "delete", id: c.id }), `${c.name} 카테고리를 지웠어요.`); }}>지우기</button>
                  </>
                ) : (
                  <>
                    {!c.viaParent && (
                      <button type="button" className="btn quiet" onClick={async () => done(await send("/api/admin/categories", { action: c.archivedAt ? "unarchive" : "archive", id: c.id }), c.archivedAt ? `${c.name}을(를) 메뉴로 되돌렸어요.` : `${c.name}을(를) 아카이브로 보냈어요.`)}>
                        {c.archivedAt ? "메뉴로 되돌리기" : "아카이브로 보내기"}
                      </button>
                    )}
                    {c.count === 0 && !cats.some((x) => x.parent === c.id) && (
                      <button type="button" className="btn quiet danger-text" onClick={() => setConfirmDel(c.id)}>지우기</button>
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
      <h2>새 카테고리</h2>
      <p className="lead">사진 모음을 하나 더 만들거나 기존 카테고리 아래에 새 하위 카테고리를 붙일 때 써요. 이름은 위 표에서 언제든 바꿀 수 있고, 주소는 그대로 남아요.</p>
      <form className="form-grid" noValidate onSubmit={async (e) => {
        e.preventDefault();
        const r = await send("/api/admin/categories", { action: "create", ...nc, parent: nc.parent || undefined });
        done(r, `${nc.name} 카테고리를 만들었어요.`);
        if (!r.error) setNc({ name: "", id: "", parent: "", view: "gallery" });
      }}>
        <div className="form-row">
          <label className="field"><span>이름</span><input type="text" value={nc.name} maxLength={20} placeholder="예: 필름 사진" onChange={(e) => setNc({ ...nc, name: e.target.value })} /></label>
          <label className="field"><span>주소</span><input type="text" value={nc.id} maxLength={64} placeholder="예: film" onChange={(e) => setNc({ ...nc, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} /><small className="hint">영문 소문자, 숫자, 하이픈만 쓸 수 있어요.</small></label>
        </div>
        <div className="form-row">
          <label className="field"><span>위치</span><select value={nc.parent} onChange={(e) => setNc({ ...nc, parent: e.target.value })}><option value="">최상단 메뉴</option>{tops.map((t) => <option key={t.id} value={t.id}>{t.name} 아래</option>)}</select></label>
          <div className="field"><span>처음 보여 줄 방식</span>
            <div className="seg" role="radiogroup" aria-label="처음 보여 줄 방식">
              {(["gallery", "list"] as const).map((v) => <label key={v}><input type="radio" name="ncView" checked={nc.view === v} onChange={() => setNc({ ...nc, view: v })} /><span>{v === "gallery" ? "갤러리" : "리스트"}</span></label>)}
            </div>
          </div>
        </div>
        <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn solid">카테고리 만들기</button></div>
      </form>
      </section>

      <section className="admin-box">
      <h2>메뉴 순서</h2>
      <p className="lead">카테고리, 페이지, 아카이브를 같은 메뉴에 섞어 배치해요. 위아래 버튼으로 순서를 바꾸면 바로 저장돼요.</p>
      <div className="menu-order">
        {menu.map((m, i) => (
          <div key={m.key}>
            <b>{m.label}<span className="kind">{m.kind}</span>{m.kidNames.length > 0 && <span className="kids">{m.kidNames.join(", ")}</span>}</b>
            {m.kidNames.length > 0 ? (
              <select value={m.kids === "active" ? "active" : "always"} aria-label={`${m.label} 하위 메뉴 표시`} onChange={(e) => saveMenu(menu.map((x, j) => (j === i ? { ...x, kids: e.target.value as "always" | "active" } : x)), "하위 메뉴 표시 방식을 바꿨어요.")}>
                <option value="always">하위 메뉴 늘 보이기</option>
                <option value="active">들어갔을 때만 보이기</option>
              </select>
            ) : <span />}
            <label className="check"><input type="checkbox" checked={m.show} onChange={(e) => saveMenu(menu.map((x, j) => (j === i ? { ...x, show: e.target.checked } : x)), e.target.checked ? "메뉴에 보이게 했어요." : "메뉴에서 숨겼어요.")} />보이기</label>
            <span className="updown">
              <button type="button" aria-label={`${m.label} 위로`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" /></button>
              <button type="button" aria-label={`${m.label} 아래로`} disabled={i === menu.length - 1} onClick={() => move(i, 1)}><Icon name="down" /></button>
            </span>
          </div>
        ))}
      </div>
      </section>
    </>
  );
}
