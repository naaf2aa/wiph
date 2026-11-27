"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ask, putToS3, waitReady } from "./MediaPanel";

type Seo = { google?: string; naver?: string; bing?: string; description?: string; ogImage?: { key: string; w: number; h: number }; noindex?: boolean };
type Issue = { slug: string; title: string; what: string[] };

/* 관리 > SEO: ① 검색엔진 등록(소유 확인 코드, 제출할 주소) ② 사이트 기본값 ③ 점검(글마다 고칠 곳) */
export function SeoAdmin({ init, site, counts, issues }: { init: Seo; site: { url: string; name: string; description: string }; counts: { posts: number }; issues: Issue[] }) {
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
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    setBusy(false);
    if (!r.ok) { setMsg({ text: j.error ?? "저장하지 못했어요.", err: true }); return false; }
    setMsg({ text: ok }); router.refresh(); return j;
  };
  async function uploadOg(f: File) {
    setUp("올리는 중…"); setMsg(null);
    try {
      const a = await ask({ kind: "photo", name: f.name, type: f.type, size: f.size });
      if (!a.id || !a.url || !a.fields) throw new Error(a.error ?? "올리지 못했어요.");
      await putToS3(a.url, a.fields, f, (p) => setUp(`올리는 중… ${p}%`));
      setUp("웹용으로 바꾸는 중…");
      await waitReady(a.id);
      const j = await send({ ogImage: a.id }, "기본 공유 이미지를 바꿨어요.");
      if (j) setOg(j.seo.ogImage);
    } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setUp(null);
  }
  const copy = (t: string) => { navigator.clipboard?.writeText(t).then(() => { setCopied(t); setTimeout(() => setCopied(""), 1600); }); };
  const sitemap = `${site.url}/sitemap.xml`, rss = `${site.url}/rss.xml`, robots = `${site.url}/robots.txt`;
  const desc = s.description || site.description;

  return (
    <div className="seo-admin">
      {s.noindex && <div className="banner warn"><span><b>사이트 전체가 검색에 나오지 않게 막혀 있어요.</b> 공개할 준비가 되면 아래 &ldquo;검색 노출&rdquo;에서 풀어 주세요.</span></div>}

      <section className="seo-sec" aria-labelledby="seoReg">
        <h2 id="seoReg">검색엔진 등록</h2>
        <p className="lead">각 검색엔진의 관리 도구에서 사이트를 추가할 때 &ldquo;HTML 태그&rdquo; 방식을 고르고, 받은 확인 코드를 아래에 붙여 넣어 저장해요. 그다음 관리 도구에서 &ldquo;확인&rdquo;을 누르고 사이트맵을 제출하면 돼요. meta 태그를 통째로 붙여 넣어도 코드만 골라 저장해요.</p>
        <div className="seo-engines">
          {([
            ["google", "Google", "https://search.google.com/search-console", "Search Console"],
            ["naver", "네이버", "https://searchadvisor.naver.com/", "서치어드바이저"],
            ["bing", "Bing", "https://www.bing.com/webmasters", "웹마스터 도구"],
          ] as const).map(([k, name, url, tool]) => (
            <label key={k} className="field">
              <span>{name} 확인 코드 {init[k] ? <em className="seo-ok">연결됨</em> : null} <a className="seo-tool" href={url} target="_blank" rel="noreferrer">{tool} 열기 ↗</a></span>
              <input type="text" value={s[k]} spellCheck={false} placeholder={`${name}에서 받은 content 값`} onChange={(e) => setS({ ...s, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        <div className="seo-urls">
          <span className="hint">제출할 주소</span>
          {[["사이트맵", sitemap], ["RSS", rss], ["robots.txt", robots]].map(([l, u]) => (
            <div key={u}><b>{l}</b><code>{u}</code><button type="button" className="btn quiet" onClick={() => copy(u)}>{copied === u ? "복사했어요" : "복사"}</button></div>
          ))}
          <p className="hint">네이버는 사이트맵과 RSS를 둘 다 제출하면 새 글이 더 빨리 반영돼요.</p>
        </div>
      </section>

      <section className="seo-sec" aria-labelledby="seoBase">
        <h2 id="seoBase">사이트 기본값</h2>
        <label className="field"><span>사이트 설명 <small className={`num${desc.length > 110 ? " over" : ""}`}>{desc.length}/110</small></span>
          <textarea rows={2} maxLength={200} value={s.description} placeholder={site.description} onChange={(e) => setS({ ...s, description: e.target.value })} />
          <small className="hint">첫 화면과 카테고리가 검색 결과·공유에 나올 때 쓰는 문장이에요. 비우면 설치할 때 정한 설명을 써요.</small>
        </label>
        <div className="seo-preview" aria-label="첫 화면 검색 결과 미리보기">
          <span className="seo-url">{site.url.replace(/^https?:\/\//, "")}</span>
          <b>{site.name}</b>
          <p>{desc.length > 130 ? `${desc.slice(0, 130)}…` : desc}</p>
        </div>
        <div className="field"><span>기본 공유 이미지</span>
          <div className="seo-og">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {og ? <img src={`/${og.key}/640.webp`} alt="" width={240} height={Math.round((240 * og.h) / Math.max(1, og.w))} /> : <div className="seo-og-empty">없음</div>}
            <div className="btn-row">
              <label className="btn">{up ?? (og ? "바꾸기" : "사진 올리기")}<input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={!!up} onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadOg(f); e.target.value = ""; }} /></label>
              {og && <button type="button" className="btn quiet" disabled={busy} onClick={async () => { if (await send({ ogImage: null }, "기본 공유 이미지를 뺐어요.")) setOg(undefined); }}>빼기</button>}
            </div>
          </div>
          <small className="hint">카카오톡·SNS에 첫 화면이나 카테고리 주소를 보낼 때 보이는 사진이에요. 가로로 긴 사진(1200×630 비율)이 좋아요. 글은 글마다 공유 이미지를 따로 만들어요.</small>
        </div>
        <div className="field"><span>검색 노출</span>
          <label className="check"><input type="checkbox" checked={s.noindex} onChange={(e) => setS({ ...s, noindex: e.target.checked })} />사이트 전체를 검색에 내보내지 않기 (시험 중인 사이트용, 방문자는 그대로 볼 수 있어요)</label>
        </div>
      </section>

      <div className="btn-row seo-save">
        <button type="button" className="btn solid" disabled={busy} onClick={() => send({ google: s.google, naver: s.naver, bing: s.bing, description: s.description, noindex: s.noindex }, "저장했어요. 검색엔진 관리 도구에서 확인을 눌러 주세요.")}>{busy ? "저장하는 중…" : "저장"}</button>
        {msg && <span className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</span>}
      </div>

      <section className="seo-sec" aria-labelledby="seoCheck">
        <h2 id="seoCheck">점검 <span className="num hint">발행한 글 {counts.posts}개 중 {issues.length}개</span></h2>
        {issues.length === 0 ? <p className="hint">고칠 곳이 없어요. 모든 글에 알맞은 제목과 설명이 있어요.</p> : (
          <ul className="seo-issues">
            {issues.map((i) => (
              <li key={i.slug}><Link href={`/admin/write?slug=${i.slug}`}>{i.title}</Link><span>{i.what.join(" · ")}</span></li>
            ))}
          </ul>
        )}
        <p className="hint">글 제목은 40자, 설명은 110자 안쪽이 검색 결과에서 잘리지 않아요. 글쓰기 화면 아래 &ldquo;검색 설정&rdquo;에서 검색용 제목·설명을 따로 정할 수 있어요.</p>
      </section>
    </div>
  );
}
