"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

type Init = { client: string; on: boolean; auto: boolean; slots: { mid: string; end: string; board: string } };

/* 관리 > 광고: 게시자 ID, 켜기, 자동 광고, 직접 정한 자리(글 중간, 글 아래, 게시판 글 아래) */
export function AdsAdmin({ init, siteUrl }: { init: Init; siteUrl: string }) {
  const t = useT("admin");
  const router = useRouter();
  const [s, setS] = useState(init);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/ads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(s) });
    const j = await r.json().catch(() => ({ error: t("common.badResponse") }));
    setBusy(false);
    if (!r.ok) { setMsg({ text: j.error, err: true }); return; }
    if (j.client) setS((x) => ({ ...x, client: j.client }));
    setMsg({ text: s.on ? t("adsAdmin.savedTheAdScript") : t("adsAdmin.saved") }); router.refresh();
  };
  const slot = (k: keyof Init["slots"], label: string, hint: string) => (
    <label className="field"><span>{label}</span>
      <input type="text" inputMode="numeric" value={s.slots[k]} placeholder={t("adsAdmin.eG1234567890")} onChange={(e) => setS({ ...s, slots: { ...s.slots, [k]: e.target.value.replace(/\D/g, "") } })} />
      <small className="hint">{hint}</small>
    </label>
  );
  return (
    <div className="seo-admin">
      <section className="seo-sec" aria-labelledby="adSteps">
        <h2 id="adSteps">{t("adsAdmin.gettingStarted")}</h2>
        <ol className="ad-steps">
          <li><a href="https://adsense.google.com/" target="_blank" rel="noreferrer">{t("adsAdmin.adsense")}</a>{rich(t("adsAdmin.signUpAndAdd"), { b: <b>{siteUrl.replace(/^https?:\/\//, "")}</b> })}</li>
          <li>{rich(t("adsAdmin.enterTheCaPub"), { b: <b>{t("adsAdmin.publisherId")}</b>, a: <a href={`${siteUrl}/ads.txt`} target="_blank" rel="noreferrer">/ads.txt</a> })}</li>
          <li>{t("adsAdmin.turnOnShowAds")}</li>
          <li>{rich(t("adsAdmin.onceApprovedTurnOn"), { b: <b>{t("adsAdmin.autoAds")}</b> })}</li>
        </ol>
        <p className="hint">{t("adsAdmin.beforeAdsGoOn")}</p>
      </section>

      <section className="seo-sec" aria-labelledby="adBase">
        <h2 id="adBase">{t("adsAdmin.settings")}</h2>
        <label className="field"><span>{t("adsAdmin.publisherId")}</span>
          <input type="text" value={s.client} spellCheck={false} placeholder="ca-pub-0000000000000000" onChange={(e) => setS({ ...s, client: e.target.value })} />
          <small className="hint">{t("adsAdmin.youCanPasteThe")}</small>
        </label>
        <div className="field"><span>{t("adminAds.ads")}</span>
          <label className="check"><input type="checkbox" checked={s.on} onChange={(e) => setS({ ...s, on: e.target.checked })} />{t("adsAdmin.showAdsAddsThe")}</label>
          <label className="check"><input type="checkbox" checked={s.auto} disabled={!s.on} onChange={(e) => setS({ ...s, auto: e.target.checked })} />{t("adsAdmin.useAutoAdsAuto")}</label>
        </div>
      </section>

      <section className="seo-sec" aria-labelledby="adSlots">
        <h2 id="adSlots">{t("adsAdmin.fixedSpots")}</h2>
        <p className="hint">{t("adsAdmin.createADisplayAd")}</p>
        <div className="form-row">
          {slot("mid", t("adsAdmin.midPost"), t("adsAdmin.onceInTheMiddle"))}
          {slot("end", t("adsAdmin.belowPosts"), t("adsAdmin.rightAfterTheEnd"))}
          {slot("board", t("adsAdmin.belowBoardPosts"), t("adsAdmin.afterTheBodyOf"))}
        </div>
      </section>

      <div className="btn-row seo-save">
        <button type="button" className="btn solid" disabled={busy} onClick={save}>{busy ? t("common.saving") : t("common.save")}</button>
        {msg && <span className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</span>}
      </div>
    </div>
  );
}
