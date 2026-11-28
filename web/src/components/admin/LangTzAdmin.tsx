"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { LANG_NAMES, LANGS, type Lang } from "@/i18n/core";
import { useT } from "@/i18n/client";
import { fmtYmdHm } from "@/lib/zone";

/* 관리 > 사이트 > 언어와 시간대. 시간대 목록은 브라우저가 아는 IANA 이름 전체(서버와 목록이 달라 화면이 어긋나지 않게 브라우저에서만 채운다) */
let cached: string[] | null = null;
const NONE: string[] = [];
const browserZones = () => {
  if (!cached) { try { cached = (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf("timeZone"); } catch { cached = ["Asia/Seoul", "UTC"]; } }
  return cached;
};
const noop = () => () => {};

export function LangTzAdmin({ lang: initLang, timeZone: initTz, now }: { lang: Lang; timeZone: string; now: number }) {
  const t = useT("admin");
  const router = useRouter();
  const [lang, setLang] = useState<Lang>(initLang);
  const [tz, setTz] = useState(initTz);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const all = useSyncExternalStore(noop, browserZones, () => NONE);
  const list = useMemo(() => (all.includes(tz) ? all : [tz, ...all]), [all, tz]);
  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/brand", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang, timeZone: tz }) });
    const j = await r.json().catch(() => ({ error: t("common.badResponse") }));
    setBusy(false);
    if (!r.ok) { setMsg({ text: j.error ?? t("common.saveFail"), err: true }); return; }
    setMsg({ text: t("site.langTz.saved") }); router.refresh();
  };
  return (
    <section className="admin-box">
      <h2>{t("site.langTz.title")}</h2>
      <p className="hint">{t("site.langTz.lead")}</p>
      <div className="form-row">
        <label className="field"><span>{t("site.langTz.lang")}</span>
          <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>{LANGS.map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}</select>
          {lang !== "ko" && <small className="hint">{t("site.langTz.privacyKo")}</small>}
        </label>
        <label className="field"><span>{t("site.langTz.tz")}</span>
          <select value={tz} onChange={(e) => setTz(e.target.value)}>{list.map((z) => <option key={z} value={z}>{z}</option>)}</select>
          <small className="hint num">{t("site.langTz.now", { time: fmtYmdHm(now, { lang, tz }) })}</small>
        </label>
      </div>
      <div className="btn-row"><button type="button" className="btn solid" disabled={busy || (lang === initLang && tz === initTz)} onClick={save}>{busy ? t("common.saving") : t("common.save")}</button></div>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
    </section>
  );
}
