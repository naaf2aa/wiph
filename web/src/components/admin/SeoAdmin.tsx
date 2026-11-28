"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ask, putToS3, waitReady } from "./MediaPanel";
import { useT } from "@/i18n/client";

type Seo = { google?: string; naver?: string; bing?: string; description?: string; ogImage?: { key: string; w: number; h: number }; noindex?: boolean };
type Issue = { slug: string; title: string; what: string[] };

/* 관리 > SEO: ① 검색엔진 등록(소유 확인 코드, 제출할 주소) ② 사이트 기본값 ③ 점검(글마다 고칠 곳) */
export function SeoAdmin({ init, site, counts, issues }: { init: Seo; site: { url: string; name: string; description: string }; counts: { posts: number }; issues: Issue[] }) {
  const tt = useT("admin");
  const router = useRouter();
  const [s, setS] = useState({ google: init.google ?? "", naver: init.naver ?? "", bing: init.bing ?? "", description: init.description ?? "", noindex: !!init.noindex });
  const [og, setOg] = useState(init.ogImage);
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [copied, setCopied] = useState("");

  const send = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/seo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: tt("common.badResponse") }));
    setBusy(false);
    if (!r.ok) { setMsg({ text: j.error ?? tt("common.saveFail"), err: true }); return false; }
    setMsg({ text: ok }); router.refresh(); return j;
  };
  async function uploadOg(f: File) {
    setUp(tt("noticesAdmin.posting")); setMsg(null);
    try {
      const a = await ask({ kind: "photo", name: f.name, type: f.type, size: f.size });
      if (!a.id || !a.url || !a.fields) throw new Error(a.error ?? tt("mediaPanel.couldntUpload"));
      await putToS3(a.url, a.fields, f, (p) => setUp(tt("seoAdmin.uploading", { p })));
      setUp(tt("mediaPanel.convertingForTheWeb"));
      await waitReady(a.id);
      const j = await send({ ogImage: a.id }, tt("seoAdmin.changedTheDefaultShare"));
      if (j) setOg(j.seo.ogImage);
    } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setUp(null);
  }
  const copy = (t: string) => { navigator.clipboard?.writeText(t).then(() => { setCopied(t); setTimeout(() => setCopied(""), 1600); }); };
  const sitemap = `${site.url}/sitemap.xml`, rss = `${site.url}/rss.xml`, robots = `${site.url}/robots.txt`;
  const desc = s.description || site.description;

  return (
    <div className="seo-admin">
      {s.noindex && <div className="banner warn"><span><b>{tt("seoAdmin.theWholeSiteIs")}</b> {tt("seoAdmin.whenYoureReadyTo")}</span></div>}

      <section className="seo-sec" aria-labelledby="seoReg">
        <h2 id="seoReg">{tt("seoAdmin.searchEngineRegistration")}</h2>
        <p className="lead">{tt("seoAdmin.whenAddingTheSite")}</p>
        <div className="seo-engines">
          {([
            ["google", "Google", "https://search.google.com/search-console", "Search Console"],
            ["naver", tt("apiAdminSeo.naver"), "https://searchadvisor.naver.com/", tt("seoAdmin.searchAdvisor")],
            ["bing", "Bing", "https://www.bing.com/webmasters", tt("seoAdmin.webmasterTools")],
          ] as const).map(([k, name, url, tool]) => (
            <label key={k} className="field">
              <span>{tt("seoAdmin.verificationCode", { name })}{init[k] ? <em className="seo-ok">{tt("seoAdmin.connected")}</em> : null} <a className="seo-tool" href={url} target="_blank" rel="noreferrer">{tt("seoAdmin.openTool", { tool })}</a></span>
              <input type="text" value={s[k]} spellCheck={false} placeholder={tt("seoAdmin.theContentValueFrom", { name })} onChange={(e) => setS({ ...s, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        <div className="seo-urls">
          <span className="hint">{tt("seoAdmin.addressesToSubmit")}</span>
          {[[tt("seoAdmin.sitemap"), sitemap], ["RSS", rss], ["robots.txt", robots]].map(([l, u]) => (
            <div key={u}><b>{l}</b><code>{u}</code><button type="button" className="btn quiet" onClick={() => copy(u)}>{copied === u ? tt("seoAdmin.copied") : tt("domainAdmin.copy")}</button></div>
          ))}
          <p className="hint">{tt("seoAdmin.forNaverSubmittingBoth")}</p>
        </div>
      </section>

      <section className="seo-sec" aria-labelledby="seoBase">
        <h2 id="seoBase">{tt("seoAdmin.siteDefaults")}</h2>
        <label className="field"><span>{tt("seoAdmin.siteDescription")} <small className={`num${desc.length > 110 ? " over" : ""}`}>{desc.length}/110</small></span>
          <textarea rows={2} maxLength={200} value={s.description} placeholder={site.description} onChange={(e) => setS({ ...s, description: e.target.value })} />
          <small className="hint">{tt("seoAdmin.theSentenceUsedWhen")}</small>
        </label>
        <div className="seo-preview" aria-label={tt("seoAdmin.homeSearchResultPreview")}>
          <span className="seo-url">{site.url.replace(/^https?:\/\//, "")}</span>
          <b>{site.name}</b>
          <p>{desc.length > 130 ? `${desc.slice(0, 130)}…` : desc}</p>
        </div>
        <div className="field"><span>{tt("seoAdmin.defaultShareImage")}</span>
          <div className="seo-og">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {og ? <img src={`/${og.key}/640.webp`} alt="" width={240} height={Math.round((240 * og.h) / Math.max(1, og.w))} /> : <div className="seo-og-empty">{tt("adminError.none")}</div>}
            <div className="btn-row">
              <label className="btn">{up ?? (og ? tt("seoAdmin.change") : tt("seoAdmin.uploadPhoto"))}<input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={!!up} onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadOg(f); e.target.value = ""; }} /></label>
              {og && <button type="button" className="btn quiet" disabled={busy} onClick={async () => { if (await send({ ogImage: null }, tt("seoAdmin.removedTheDefaultShare"))) setOg(undefined); }}>{tt("mediaPanel.remove")}</button>}
            </div>
          </div>
          <small className="hint">{tt("seoAdmin.thePhotoShownWhen")}</small>
        </div>
        <div className="field"><span>{tt("seoAdmin.searchVisibility")}</span>
          <label className="check"><input type="checkbox" checked={s.noindex} onChange={(e) => setS({ ...s, noindex: e.target.checked })} />{tt("seoAdmin.hideTheWholeSite")}</label>
        </div>
      </section>

      <div className="btn-row seo-save">
        <button type="button" className="btn solid" disabled={busy} onClick={() => send({ google: s.google, naver: s.naver, bing: s.bing, description: s.description, noindex: s.noindex }, tt("seoAdmin.savedClickVerifyIn"))}>{busy ? tt("common.saving") : tt("common.save")}</button>
        {msg && <span className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</span>}
      </div>

      <section className="seo-sec" aria-labelledby="seoCheck">
        <h2 id="seoCheck">{tt("seoAdmin.check")} <span className="num hint">{tt("seoAdmin.ofPublishedPosts", { posts: counts.posts, n: issues.length })}</span></h2>
        {issues.length === 0 ? <p className="hint">{tt("seoAdmin.nothingToFixEvery")}</p> : (
          <ul className="seo-issues">
            {issues.map((i) => (
              <li key={i.slug}><Link href={`/admin/write?slug=${i.slug}`}>{i.title}</Link><span>{i.what.join(" · ")}</span></li>
            ))}
          </ul>
        )}
        <p className="hint">{tt("seoAdmin.titlesUnder40Characters")}</p>
      </section>
    </div>
  );
}
