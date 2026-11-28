"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/i18n/client";

type N = { sk: string; scope: string; where: string; title: string; at: string };

async function send(method: string, body: unknown, badResponse: string) {
  const r = await fetch("/api/admin/notices", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: badResponse })) as Promise<{ ok?: boolean; error?: string }>;
}

/* 관리 > 공지: 쓰기(보일 곳 고르기), 목록, 고치기(공지 화면에서), 내리기 */
export function NoticesAdmin({ boards, notices }: { boards: { id: string; name: string }[]; notices: N[] }) {
  const t = useT("admin");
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
      <h2>{t("noticesAdmin.postedNotices")}</h2>
      {notices.length ? (
        <div className="notice-list">
          {notices.map((n) => (
            <div key={n.sk}>
              <span className={`scope${n.scope === "home" || n.scope === "feed" ? " home" : ""}`}>{n.where}</span>
              <span>{n.title}{n.scope === "home" && pinned[0]?.sk !== n.sk && <small className="hint"> {t("noticesAdmin.hiddenBehindAMore")}</small>}</span>
              <span className="hint num">{n.at}</span>
              <a className="btn quiet" href={`/notice/${encodeURIComponent(n.sk)}?edit=1`}>{t("noticesAdmin.edit")}</a>
              <button type="button" className="btn quiet" onClick={async () => done(await send("DELETE", { sk: n.sk }, t("common.badResponse")), t("noticesAdmin.tookDownTheNotice"))}>{t("noticesAdmin.takeDown")}</button>
            </div>
          ))}
        </div>
      ) : <div className="empty"><span>{t("noticesAdmin.noNoticesPosted")}</span></div>}
      </section>

      <section className="admin-box">
      <h2>{t("noticesAdmin.newNotice")}</h2>
      <form className="form-grid" noValidate onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        const ok = done(await send("POST", nt, t("common.badResponse")), nt.scope === "home" ? t("noticesAdmin.pinnedTheNoticeTo") : nt.scope === "feed" ? t("noticesAdmin.postedTheNoticeTo") : t("noticesAdmin.postedTheNotice"));
        setBusy(false); if (ok) setNt({ ...nt, title: "", body: "" });
      }}>
        <div className="form-row">
          <label className="field"><span>{t("noticesAdmin.whereItAppears")}</span>
            <select value={nt.scope} onChange={(e) => setNt({ ...nt, scope: e.target.value })}>
              <optgroup label={t("noticesAdmin.homeScreenLatestPosts")}>
                <option value="home">{t("noticesAdmin.pinToTheTop")}</option>
                <option value="feed">{t("noticesAdmin.publishToLatestPosts")}</option>
              </optgroup>
              {boards.length > 0 && <optgroup label={t("adminBoards.boards")}>
                <option value="all">{t("noticesAdmin.pinAboveAllBoards")}</option>
                {boards.map((b) => <option key={b.id} value={b.id}>{t("noticesAdmin.pinAbove", { name: b.name })}</option>)}
              </optgroup>}
            </select>
          </label>
          <label className="field"><span>{t("admin.title")}</span><input type="text" value={nt.title} maxLength={80} onChange={(e) => setNt({ ...nt, title: e.target.value })} /></label>
        </div>
        <label className="field"><span>{t("noticesAdmin.content")}</span><textarea rows={6} value={nt.body} onChange={(e) => setNt({ ...nt, body: e.target.value })} /><small className="hint">{t("noticesAdmin.youCanUseMarkdown")}{nt.scope === "home" && pinned.length > 0 && t("noticesAdmin.ifANoticeIs")}</small></label>
        <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn solid" disabled={busy}>{busy ? t("noticesAdmin.posting") : t("noticesAdmin.postNotice")}</button></div>
      </form>
      </section>
    </>
  );
}
