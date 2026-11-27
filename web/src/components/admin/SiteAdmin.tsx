"use client";
/* eslint-disable @next/next/no-img-element -- 관리 화면 미리보기: 올린 사진(이미 webp로 변환됨)을 그대로 보여 준다 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { LogoConfig, Skin } from "@/site";
import { ask, putToS3, waitReady } from "./MediaPanel";

type Fields = { name: string; description: string; about: string; operator: string; contact: string; privacyEffective: string; since: string; skin: Skin; accent: string; accentDark: string };
type Logo = { type: "text"; text: string } | { type: "image"; key: string; w: number; h: number } | { type: "skin" | "deltav" } | null;
export type SkinOption = { id: Skin; name: string; ex: string; logo: boolean };

/* 관리 > 사이트: ① 이름과 소개 ② 로고 ③ 파비콘 ④ 스킨과 강조색. 저장하면 바로 바뀐다 */
export function SiteAdmin({ brand, defaults, logo: initLogo, favicon: initFav, preview, skins }: {
  brand: Fields; defaults: { name: string; description: string; about: string; operator: string; contact: string; privacyEffective: string; since: string };
  logo: Logo; favicon: string | null; preview: { name: string; logo: LogoConfig }; skins: SkinOption[];
}) {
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
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    setBusy(false);
    if (!r.ok) { setMsg({ text: j.error ?? "저장하지 못했어요.", err: true }); return null; }
    setMsg({ text: ok }); router.refresh();
    return j.brand as { logo?: Logo; favicon?: { key: string } };
  };
  async function upload(what: "logo" | "favicon", file: File) {
    setUp({ what, text: "올리는 중…" }); setMsg(null);
    try {
      const a = await ask({ kind: "photo", name: file.name, type: file.type, size: file.size });
      if (!a.id || !a.url || !a.fields) throw new Error(a.error ?? "올리지 못했어요.");
      await putToS3(a.url, a.fields, file, (p) => setUp({ what, text: `올리는 중… ${p}%` }));
      setUp({ what, text: "웹용으로 바꾸는 중…" });
      await waitReady(a.id);
      if (what === "logo") { const b = await send({ logo: { type: "image", media: a.id } }, "로고를 바꿨어요."); if (b) setLogo(b.logo ?? null); }
      else { const b = await send({ favicon: a.id }, "파비콘을 바꿨어요."); if (b) setFav(b.favicon?.key ?? null); }
    } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setUp(null);
  }
  const set = (k: keyof Fields) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const logoNow = logo?.type ?? "none";

  return (
    <div className="site-admin">
      <section className="admin-box">
        <h2>이름과 소개</h2>
        <p className="hint">브라우저 탭, 검색 결과, 공유 카드, 구독 메일에 이 이름이 나와요.</p>
        <label className="field"><span>사이트 이름</span><input type="text" maxLength={30} value={f.name} placeholder={defaults.name} onChange={set("name")} /></label>
        <label className="field"><span>한 줄 설명</span><input type="text" maxLength={120} value={f.description} placeholder={defaults.description} onChange={set("description")} /><small>기본 스킨 첫 화면 제목과 검색 설명(관리 &gt; SEO에서 따로 정하지 않았을 때)에 써요.</small></label>
        <label className="field"><span>첫 화면 소개</span><textarea rows={3} maxLength={300} value={f.about} placeholder={defaults.about} onChange={set("about")} /></label>
        <label className="field"><span>운영자 이름</span><input type="text" maxLength={30} value={f.operator} placeholder={defaults.operator} onChange={set("operator")} /><small>바닥글 ©, 글쓴이, 개인정보처리방침에 나와요.</small></label>
        <div className="form-row">
          <label className="field"><span>운영자 연락 메일</span><input type="email" maxLength={120} value={f.contact} placeholder={defaults.contact || "you@example.com"} onChange={set("contact")} /><small>개인정보처리방침의 문의처예요.</small></label>
          <label className="field"><span>처리방침 시행일</span><input type="date" value={f.privacyEffective} placeholder={defaults.privacyEffective} onChange={set("privacyEffective")} /><small>처리방침을 바꾸면 새로 적어요.</small></label>
          <label className="field"><span>시작 연도</span><input type="number" min={1990} max={2100} value={f.since} placeholder={defaults.since} onChange={set("since")} /><small>바닥글 © 옆에 나와요.</small></label>
        </div>
        <div className="row-acts">
          <button type="button" className="btn solid" disabled={busy} onClick={() => send({ name: f.name, description: f.description, about: f.about, operator: f.operator, contact: f.contact, privacyEffective: f.privacyEffective, since: f.since }, "이름과 소개를 저장했어요.")}>저장</button>
        </div>
      </section>

      <section className="admin-box">
        <h2>로고</h2>
        <p className="hint">머리말 왼쪽에 나와요. 지금: <b>{preview.logo.type === "image" ? "사진 로고" : preview.logo.type === "text" ? `글자 "${preview.logo.text}"` : preview.logo.type === "skin" || preview.logo.type === "deltav" ? "스킨 로고" : `사이트 이름 "${preview.name}"`}</b></p>
        {logo?.type === "image" && <div className="logo-prev"><img src={`/${logo.key}/640.webp`} alt="지금 로고" /></div>}
        <div className="logo-pick">
          <label className="field"><span>글자 로고</span>
            <div className="inline"><input type="text" maxLength={20} value={logoText} placeholder={f.name || defaults.name} onChange={(e) => setLogoText(e.target.value)} />
              <button type="button" className="btn" disabled={busy || !logoText.trim()} onClick={async () => { const b = await send({ logo: { type: "text", text: logoText } }, "글자 로고로 바꿨어요."); if (b) setLogo(b.logo ?? null); }}>글자로 쓰기</button></div>
          </label>
          <div className="field"><span>사진 로고</span>
            <div className="inline">
              <label className="btn">{up?.what === "logo" ? up.text : "사진 올리기"}<input type="file" accept="image/png,image/webp,image/jpeg" hidden disabled={!!up} onChange={(e) => { const x = e.target.files?.[0]; if (x) upload("logo", x); e.target.value = ""; }} /></label>
              <small>가로로 긴 PNG(투명 배경)가 잘 어울려요. 높이 32px 안팎으로 보여요.</small>
            </div>
          </div>
          <div className="inline">
            {skins.find((s) => s.id === f.skin)?.logo && logoNow !== "skin" && logoNow !== "deltav" && <button type="button" className="btn quiet" disabled={busy} onClick={async () => { const b = await send({ logo: { type: "skin" } }, "스킨 로고로 바꿨어요."); if (b) setLogo(b.logo ?? null); }}>스킨 로고 쓰기</button>}
            {logo && <button type="button" className="btn quiet" disabled={busy} onClick={async () => { if (await send({ logo: null }, "설치할 때 정한 로고로 돌렸어요.")) { setLogo(null); setLogoText(""); } }}>처음 값으로</button>}
          </div>
        </div>
      </section>

      <section className="admin-box">
        <h2>파비콘</h2>
        <p className="hint">브라우저 탭과 휴대폰 홈 화면 아이콘이에요. 정사각형 사진을 올려 주세요(512×512 이상 권장).</p>
        <div className="fav-row">
          <span className="fav-prev">{fav ? <img src={`/${fav}/640.webp`} alt="지금 파비콘" /> : <img src="/icon.svg" alt="기본 파비콘" />}</span>
          <label className="btn">{up?.what === "favicon" ? up.text : fav ? "바꾸기" : "사진 올리기"}<input type="file" accept="image/png,image/webp,image/jpeg" hidden disabled={!!up} onChange={(e) => { const x = e.target.files?.[0]; if (x) upload("favicon", x); e.target.value = ""; }} /></label>
          {fav && <button type="button" className="btn quiet" disabled={busy} onClick={async () => { if (await send({ favicon: null }, "기본 파비콘으로 돌렸어요.")) setFav(null); }}>기본으로</button>}
        </div>
        <small className="hint">브라우저가 예전 아이콘을 기억하고 있으면 바뀐 모습이 늦게 보일 수 있어요.</small>
      </section>

      <section className="admin-box">
        <h2>{skins.length > 1 ? "스킨과 강조색" : "강조색"}</h2>
        {skins.length > 1 && <div className="skin-pick" role="radiogroup" aria-label="스킨">
          {skins.map((s) => (
            <label key={s.id} className={f.skin === s.id ? "on" : undefined}>
              <input type="radio" name="skin" checked={f.skin === s.id} onChange={() => setF({ ...f, skin: s.id })} />
              <b>{s.name}</b><span>{s.ex}</span>
            </label>
          ))}
        </div>}
        <div className="color-row">
          <label className="field"><span>강조색(밝은 화면)</span><div className="inline"><input type="color" value={f.accent || "#2563eb"} onChange={set("accent")} /><code>{f.accent || "스킨 기본"}</code>{f.accent && <button type="button" className="btn quiet" onClick={() => setF({ ...f, accent: "" })}>기본으로</button>}</div></label>
          <label className="field"><span>강조색(어두운 화면)</span><div className="inline"><input type="color" value={f.accentDark || "#60a5fa"} onChange={set("accentDark")} /><code>{f.accentDark || "스킨 기본"}</code>{f.accentDark && <button type="button" className="btn quiet" onClick={() => setF({ ...f, accentDark: "" })}>기본으로</button>}</div></label>
        </div>
        <div className="row-acts">
          <button type="button" className="btn solid" disabled={busy} onClick={() => send({ skin: f.skin, accent: f.accent || null, accentDark: f.accentDark || null }, skins.length > 1 ? "스킨과 강조색을 저장했어요. 다른 창은 새로고침하면 바뀌어요." : "강조색을 저장했어요.")}>저장</button>
        </div>
      </section>

      {msg && <p className={`site-msg ${msg.err ? "err" : "hint"}`} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
    </div>
  );
}
