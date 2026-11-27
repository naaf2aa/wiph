"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type N = { sk: string; scope: string; where: string; title: string; at: string };

async function send(method: string, body: unknown) {
  const r = await fetch("/api/admin/notices", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." })) as Promise<{ ok?: boolean; error?: string }>;
}

/* 관리 > 공지: 쓰기(보일 곳 고르기), 목록, 고치기(공지 화면에서), 내리기 */
export function NoticesAdmin({ boards, notices }: { boards: { id: string; name: string }[]; notices: N[] }) {
  const router = useRouter();
  const [nt, setNt] = useState({ scope: "home", title: "", body: "" });
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const done = (r: { error?: string }, ok: string) => { setMsg(r.error ? { text: r.error, err: true } : { text: ok }); if (!r.error) router.refresh(); return !r.error; };
  const pinned = notices.filter((n) => n.scope === "home");
  return (
    <>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      <section className="admin-box">
      <h2>올라간 공지</h2>
      {notices.length ? (
        <div className="notice-list">
          {notices.map((n) => (
            <div key={n.sk}>
              <span className={`scope${n.scope === "home" || n.scope === "feed" ? " home" : ""}`}>{n.where}</span>
              <span>{n.title}{n.scope === "home" && pinned[0]?.sk !== n.sk && <small className="hint"> · 더 최근 고정 공지에 가려져 안 보여요</small>}</span>
              <span className="hint num">{n.at}</span>
              <a className="btn quiet" href={`/notice/${encodeURIComponent(n.sk)}?edit=1`}>고치기</a>
              <button type="button" className="btn quiet" onClick={async () => done(await send("DELETE", { sk: n.sk }), "공지를 내렸어요.")}>내리기</button>
            </div>
          ))}
        </div>
      ) : <div className="empty"><span>올라간 공지가 없어요.</span></div>}
      </section>

      <section className="admin-box">
      <h2>새 공지</h2>
      <form className="form-grid" noValidate onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        const ok = done(await send("POST", nt), nt.scope === "home" ? "첫 화면 맨 위에 공지를 고정했어요." : nt.scope === "feed" ? "최신 글에 공지를 올렸어요." : "공지를 올렸어요.");
        setBusy(false); if (ok) setNt({ ...nt, title: "", body: "" });
      }}>
        <div className="form-row">
          <label className="field"><span>보일 곳</span>
            <select value={nt.scope} onChange={(e) => setNt({ ...nt, scope: e.target.value })}>
              <optgroup label="첫 화면(최신 글)">
                <option value="home">최신 글 맨 위에 고정</option>
                <option value="feed">최신 글에 발행(글처럼 흘러감)</option>
              </optgroup>
              {boards.length > 0 && <optgroup label="게시판">
                <option value="all">모든 게시판 위에 고정</option>
                {boards.map((b) => <option key={b.id} value={b.id}>{b.name} 위에 고정</option>)}
              </optgroup>}
            </select>
          </label>
          <label className="field"><span>제목</span><input type="text" value={nt.title} maxLength={80} onChange={(e) => setNt({ ...nt, title: e.target.value })} /></label>
        </div>
        <label className="field"><span>내용</span><textarea rows={6} value={nt.body} onChange={(e) => setNt({ ...nt, body: e.target.value })} /><small className="hint">마크다운을 쓸 수 있어요.{nt.scope === "home" && pinned.length > 0 && " 이미 고정한 공지가 있으면 새 공지가 그 자리를 대신해요(옛 공지는 목록에 남아 있다가 내리면 지워져요)."}</small></label>
        <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn solid" disabled={busy}>{busy ? "올리는 중…" : "공지 올리기"}</button></div>
      </form>
      </section>
    </>
  );
}
