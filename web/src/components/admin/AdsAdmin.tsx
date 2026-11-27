"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Init = { client: string; on: boolean; auto: boolean; slots: { mid: string; end: string; board: string } };

/* 관리 > 광고: 게시자 ID, 켜기, 자동 광고, 직접 정한 자리(글 중간, 글 아래, 게시판 글 아래) */
export function AdsAdmin({ init, siteUrl }: { init: Init; siteUrl: string }) {
  const router = useRouter();
  const [s, setS] = useState(init);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/ads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(s) });
    const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
    setBusy(false);
    if (!r.ok) { setMsg({ text: j.error, err: true }); return; }
    if (j.client) setS((x) => ({ ...x, client: j.client }));
    setMsg({ text: s.on ? "저장했어요. 1분 안에 공개 화면에 광고 스크립트가 들어가요." : "저장했어요." }); router.refresh();
  };
  const slot = (k: keyof Init["slots"], label: string, hint: string) => (
    <label className="field"><span>{label}</span>
      <input type="text" inputMode="numeric" value={s.slots[k]} placeholder="예: 1234567890" onChange={(e) => setS({ ...s, slots: { ...s.slots, [k]: e.target.value.replace(/\D/g, "") } })} />
      <small className="hint">{hint}</small>
    </label>
  );
  return (
    <div className="seo-admin">
      <section className="seo-sec" aria-labelledby="adSteps">
        <h2 id="adSteps">처음 붙이는 순서</h2>
        <ol className="ad-steps">
          <li><a href="https://adsense.google.com/" target="_blank" rel="noreferrer">애드센스 ↗</a>에 가입하고 사이트 <b>{siteUrl.replace(/^https?:\/\//, "")}</b>를 추가해요.</li>
          <li>계정 정보의 <b>게시자 ID</b>(ca-pub-숫자)를 아래에 넣고 저장해요. 그러면 <a href={`${siteUrl}/ads.txt`} target="_blank" rel="noreferrer">/ads.txt</a>가 자동으로 생겨요.</li>
          <li>&ldquo;광고 켜기&rdquo;를 켜고 저장한 뒤, 애드센스 화면에서 사이트 검토를 요청해요. 검토는 며칠~몇 주 걸려요.</li>
          <li>승인되면 애드센스에서 <b>자동 광고</b>를 켜거나, 광고 단위를 만들어 그 ID를 아래 자리에 넣어요.</li>
        </ol>
        <p className="hint">광고를 켜기 전에 개인정보처리방침에 광고 쿠키 안내가 들어가요(광고를 켜면 처리방침에 자동으로 보여요). 처리방침이 바뀌므로 켜기 7일 전에 공지를 올려 주세요.</p>
      </section>

      <section className="seo-sec" aria-labelledby="adBase">
        <h2 id="adBase">설정</h2>
        <label className="field"><span>게시자 ID</span>
          <input type="text" value={s.client} spellCheck={false} placeholder="ca-pub-0000000000000000" onChange={(e) => setS({ ...s, client: e.target.value })} />
          <small className="hint">애드센스 코드나 ads.txt 줄을 통째로 붙여 넣어도 ID만 골라 저장해요.</small>
        </label>
        <div className="field"><span>광고</span>
          <label className="check"><input type="checkbox" checked={s.on} onChange={(e) => setS({ ...s, on: e.target.checked })} />광고 켜기 (공개 화면에 애드센스 스크립트를 넣어요)</label>
          <label className="check"><input type="checkbox" checked={s.auto} disabled={!s.on} onChange={(e) => setS({ ...s, auto: e.target.checked })} />자동 광고 쓰기 (애드센스 화면에서 켠 자동 광고가 자리를 알아서 잡아요)</label>
        </div>
      </section>

      <section className="seo-sec" aria-labelledby="adSlots">
        <h2 id="adSlots">직접 정한 자리</h2>
        <p className="hint">애드센스 &gt; 광고 &gt; 광고 단위 기준에서 &ldquo;디스플레이 광고&rdquo;를 만들고, 코드의 data-ad-slot 숫자를 넣어요. 비운 자리에는 광고가 나오지 않아요. 자동 광고와 같이 써도 돼요.</p>
        <div className="form-row">
          {slot("mid", "글 중간", "문단이 8개 넘는 긴 글의 가운데에 한 번")}
          {slot("end", "글 아래", "블로그 글 본문이 끝난 바로 뒤")}
          {slot("board", "게시판 글 아래", "게시판 글 본문 뒤")}
        </div>
      </section>

      <div className="btn-row seo-save">
        <button type="button" className="btn solid" disabled={busy} onClick={save}>{busy ? "저장하는 중…" : "저장"}</button>
        {msg && <span className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</span>}
      </div>
    </div>
  );
}
