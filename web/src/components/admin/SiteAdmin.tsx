"use client";
/* eslint-disable @next/next/no-img-element -- 관리 화면 미리보기: 올린 사진(이미 webp로 변환됨)을 그대로 보여 준다 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { LogoConfig, Skin } from "@/site";
import { ask, putToS3, waitReady } from "./MediaPanel";
import { useT } from "@/i18n/client";

type Fields = { name: string; description: string; about: string; operator: string; contact: string; privacyEffective: string; since: string; skin: Skin; accent: string; accentDark: string };
type Logo = { type: "text"; text: string } | { type: "image"; key: string; w: number; h: number } | { type: "skin" | "deltav" } | null;
export type SkinOption = { id: Skin; name: string; ex: string; logo: boolean };

/* 관리 > 사이트: ① 이름과 소개 ② 로고 ③ 파비콘 ④ 스킨과 강조색. 저장하면 바로 바뀐다 */
export function SiteAdmin({ brand, defaults, logo: initLogo, favicon: initFav, preview, skins }: {
  brand: Fields; defaults: { name: string; description: string; about: string; operator: string; contact: string; privacyEffective: string; since: string };
  logo: Logo; favicon: string | null; preview: { name: string; logo: LogoConfig }; skins: SkinOption[];
}) {
  const t = useT("admin");
  const router = useRouter();
  const [f, setF] = useState(brand);
  const [logo, setLogo] = useState<Logo>(initLogo);
  const [logoText, setLogoText] = useState(initLogo?.type === "text" ? initLogo.text : "");
  const [fav, setFav] = useState(initFav);
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState<{ what: "logo" | "favicon"; text: string } | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);

  const send = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/brand", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: t("common.badResponse") }));
    setBusy(false);
    if (!r.ok) { setMsg({ text: j.error ?? t("common.saveFail"), err: true }); return null; }
    setMsg({ text: ok }); router.refresh();
    return j.brand as { logo?: Logo; favicon?: { key: string } };
  };
  async function upload(what: "logo" | "favicon", file: File) {
    setUp({ what, text: t("noticesAdmin.posting") }); setMsg(null);
    try {
      const a = await ask({ kind: "photo", name: file.name, type: file.type, size: file.size });
      if (!a.id || !a.url || !a.fields) throw new Error(a.error ?? t("mediaPanel.couldntUpload"));
      await putToS3(a.url, a.fields, file, (p) => setUp({ what, text: t("seoAdmin.uploading", { p }) }));
      setUp({ what, text: t("mediaPanel.convertingForTheWeb") });
      await waitReady(a.id);
      if (what === "logo") { const b = await send({ logo: { type: "image", media: a.id } }, t("siteAdmin.changedTheLogo")); if (b) setLogo(b.logo ?? null); }
      else { const b = await send({ favicon: a.id }, t("siteAdmin.changedTheFavicon")); if (b) setFav(b.favicon?.key ?? null); }
    } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setUp(null);
  }
  const set = (k: keyof Fields) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const logoNow = logo?.type ?? "none";

  return (
    <div className="site-admin">
      <section className="admin-box">
        <h2>{t("siteAdmin.nameAndIntro")}</h2>
        <p className="hint">{t("siteAdmin.thisNameAppearsIn")}</p>
        <label className="field"><span>{t("apiAdminBrand.siteName")}</span><input type="text" maxLength={30} value={f.name} placeholder={defaults.name} onChange={set("name")} /></label>
        <label className="field"><span>{t("apiAdminBrand.oneLineDescription")}</span><input type="text" maxLength={120} value={f.description} placeholder={defaults.description} onChange={set("description")} /><small>{t("siteAdmin.usedForTheDefault")}</small></label>
        <label className="field"><span>{t("apiAdminBrand.homeIntro")}</span><textarea rows={3} maxLength={300} value={f.about} placeholder={defaults.about} onChange={set("about")} /></label>
        <label className="field"><span>{t("apiAdminBrand.operatorName")}</span><input type="text" maxLength={30} value={f.operator} placeholder={defaults.operator} onChange={set("operator")} /><small>{t("siteAdmin.shownInTheFooter")}</small></label>
        <div className="form-row">
          <label className="field"><span>{t("siteAdmin.operatorContactEmail")}</span><input type="email" maxLength={120} value={f.contact} placeholder={defaults.contact || "you@example.com"} onChange={set("contact")} /><small>{t("siteAdmin.theContactAddressIn")}</small></label>
          <label className="field"><span>{t("siteAdmin.privacyPolicyEffectiveDate")}</span><input type="date" value={f.privacyEffective} placeholder={defaults.privacyEffective} onChange={set("privacyEffective")} /><small>{t("siteAdmin.updateItWhenYou")}</small></label>
          <label className="field"><span>{t("siteAdmin.startYear")}</span><input type="number" min={1990} max={2100} value={f.since} placeholder={defaults.since} onChange={set("since")} /><small>{t("siteAdmin.shownNextToIn")}</small></label>
        </div>
        <div className="row-acts">
          <button type="button" className="btn solid" disabled={busy} onClick={() => send({ name: f.name, description: f.description, about: f.about, operator: f.operator, contact: f.contact, privacyEffective: f.privacyEffective, since: f.since }, t("siteAdmin.savedTheNameAnd"))}>{t("common.save")}</button>
        </div>
      </section>

      <section className="admin-box">
        <h2>{t("siteAdmin.logo")}</h2>
        <p className="hint">{t("siteAdmin.shownAtTheLeft")} <b>{preview.logo.type === "image" ? t("siteAdmin.imageLogo") : preview.logo.type === "text" ? t("siteAdmin.text", { text: preview.logo.text }) : preview.logo.type === "skin" || preview.logo.type === "deltav" ? t("siteAdmin.skinLogo") : t("siteAdmin.siteName", { name: preview.name })}</b></p>
        {logo?.type === "image" && <div className="logo-prev"><img src={`/${logo.key}/640.webp`} alt={t("siteAdmin.currentLogo")} /></div>}
        <div className="logo-pick">
          <label className="field"><span>{t("siteAdmin.textLogo")}</span>
            <div className="inline"><input type="text" maxLength={20} value={logoText} placeholder={f.name || defaults.name} onChange={(e) => setLogoText(e.target.value)} />
              <button type="button" className="btn" disabled={busy || !logoText.trim()} onClick={async () => { const b = await send({ logo: { type: "text", text: logoText } }, t("siteAdmin.switchedToAText")); if (b) setLogo(b.logo ?? null); }}>{t("siteAdmin.useText")}</button></div>
          </label>
          <div className="field"><span>{t("siteAdmin.imageLogo")}</span>
            <div className="inline">
              <label className="btn">{up?.what === "logo" ? up.text : t("seoAdmin.uploadPhoto")}<input type="file" accept="image/png,image/webp,image/jpeg" hidden disabled={!!up} onChange={(e) => { const x = e.target.files?.[0]; if (x) upload("logo", x); e.target.value = ""; }} /></label>
              <small>{t("siteAdmin.aWidePngWith")}</small>
            </div>
          </div>
          <div className="inline">
            {skins.find((s) => s.id === f.skin)?.logo && logoNow !== "skin" && logoNow !== "deltav" && <button type="button" className="btn quiet" disabled={busy} onClick={async () => { const b = await send({ logo: { type: "skin" } }, t("siteAdmin.switchedToTheSkin")); if (b) setLogo(b.logo ?? null); }}>{t("siteAdmin.useSkinLogo")}</button>}
            {logo && <button type="button" className="btn quiet" disabled={busy} onClick={async () => { if (await send({ logo: null }, t("siteAdmin.restoredTheLogoSet"))) { setLogo(null); setLogoText(""); } }}>{t("siteAdmin.reset")}</button>}
          </div>
        </div>
      </section>

      <section className="admin-box">
        <h2>{t("siteAdmin.favicon")}</h2>
        <p className="hint">{t("siteAdmin.theIconForBrowser")}</p>
        <div className="fav-row">
          <span className="fav-prev">{fav ? <img src={`/${fav}/640.webp`} alt={t("siteAdmin.currentFavicon")} /> : <img src="/icon.svg" alt={t("siteAdmin.defaultFavicon")} />}</span>
          <label className="btn">{up?.what === "favicon" ? up.text : fav ? t("seoAdmin.change") : t("seoAdmin.uploadPhoto")}<input type="file" accept="image/png,image/webp,image/jpeg" hidden disabled={!!up} onChange={(e) => { const x = e.target.files?.[0]; if (x) upload("favicon", x); e.target.value = ""; }} /></label>
          {fav && <button type="button" className="btn quiet" disabled={busy} onClick={async () => { if (await send({ favicon: null }, t("siteAdmin.restoredTheDefaultFavicon"))) setFav(null); }}>{t("siteAdmin.useDefault")}</button>}
        </div>
        <small className="hint">{t("siteAdmin.ifTheBrowserRemembers")}</small>
      </section>

      <section className="admin-box">
        <h2>{skins.length > 1 ? t("siteAdmin.skinAndAccentColor") : t("siteAdmin.accentColor")}</h2>
        {skins.length > 1 && <div className="skin-pick" role="radiogroup" aria-label={t("siteAdmin.skin")}>
          {skins.map((s) => (
            <label key={s.id} className={f.skin === s.id ? "on" : undefined}>
              <input type="radio" name="skin" checked={f.skin === s.id} onChange={() => setF({ ...f, skin: s.id })} />
              <b>{s.name}</b><span>{s.ex}</span>
            </label>
          ))}
        </div>}
        <div className="color-row">
          <label className="field"><span>{t("siteAdmin.accentColorLight")}</span><div className="inline"><input type="color" value={f.accent || "#2563eb"} onChange={set("accent")} /><code>{f.accent || t("siteAdmin.skinDefault")}</code>{f.accent && <button type="button" className="btn quiet" onClick={() => setF({ ...f, accent: "" })}>{t("siteAdmin.useDefault")}</button>}</div></label>
          <label className="field"><span>{t("siteAdmin.accentColorDark")}</span><div className="inline"><input type="color" value={f.accentDark || "#60a5fa"} onChange={set("accentDark")} /><code>{f.accentDark || t("siteAdmin.skinDefault")}</code>{f.accentDark && <button type="button" className="btn quiet" onClick={() => setF({ ...f, accentDark: "" })}>{t("siteAdmin.useDefault")}</button>}</div></label>
        </div>
        <div className="row-acts">
          <button type="button" className="btn solid" disabled={busy} onClick={() => send({ skin: f.skin, accent: f.accent || null, accentDark: f.accentDark || null }, skins.length > 1 ? t("siteAdmin.savedTheSkinAnd") : t("siteAdmin.savedTheAccentColor"))}>{t("common.save")}</button>
        </div>
      </section>

      {msg && <p className={`site-msg ${msg.err ? "err" : "hint"}`} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
    </div>
  );
}
