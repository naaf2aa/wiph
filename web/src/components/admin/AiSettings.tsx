"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type P = "claude" | "openai" | "gemini";
type Info = { name: string; defaultModel: string; keyUrl: string };

/* 내 정보 > AI 연결: 서비스·모델·내 API 키. 키는 서버에서 암호화해 저장하고, 다시 보여 주지 않는다(끝 4자리만). */
export function AiSettings({ providers, current }: { providers: Record<P, Info>; current: { provider: P; model: string; keyHint?: string } | null }) {
  const router = useRouter();
  const [provider, setProvider] = useState<P>(current?.provider ?? "claude");
  const [model, setModel] = useState(current?.model ?? providers.claude.defaultModel);
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (body: object, ok: string) => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) { setMsg({ text: j.error ?? "저장하지 못했어요.", err: true }); return; }
    setKey(""); setMsg({ text: ok }); router.refresh();
  };
  return (
    <form className="form-grid" noValidate onSubmit={(e) => { e.preventDefault(); send({ action: "config", provider, model, key }, "저장했어요. 글쓰기 화면의 'AI로 쓰기'에서 쓸 수 있어요."); }}>
      <p className="lead">내 API 키를 넣으면 글쓰기 화면의 &ldquo;AI로 쓰기&rdquo;로 초안을 만들거나 쓴 글을 이어 쓰고 다듬을 수 있어요. 사용 요금은 넣은 키의 계정으로 청구돼요. 키는 나만 쓰고, 다른 회원이나 운영자가 쓸 수 없어요.</p>
      <div className="field"><span>서비스</span>
        <div className="seg" role="radiogroup" aria-label="AI 서비스">
          {(Object.keys(providers) as P[]).map((p) => (
            <label key={p}><input type="radio" name="aiprov" checked={provider === p} onChange={() => { setProvider(p); setModel(p === current?.provider ? current.model : providers[p].defaultModel); }} /><span>{providers[p].name}</span></label>
          ))}
        </div>
      </div>
      <label className="field"><span>모델</span><input type="text" value={model} maxLength={80} onChange={(e) => setModel(e.target.value)} />
        <small className="hint">기본값은 {providers[provider].defaultModel}이에요. 서비스가 새 모델을 내면 이름을 바꿔 넣으면 돼요.</small>
      </label>
      <label className="field"><span>API 키</span><input type="password" autoComplete="off" value={key} placeholder={current?.keyHint && provider === current.provider ? `저장됨 (…${current.keyHint}) · 바꿀 때만 넣어요` : "API 키"} onChange={(e) => setKey(e.target.value)} />
        <small className="hint">키는 <a href={providers[provider].keyUrl} target="_blank" rel="noreferrer">{providers[provider].name} 콘솔</a>에서 만들어요. 서버에서 암호화해 저장하고 화면에 다시 보여 주지 않아요.</small>
      </label>
      <div className="btn-row">
        <button type="submit" className="btn solid" disabled={busy}>{busy ? "저장하는 중…" : "저장"}</button>
        {current && <button type="button" className="btn quiet danger-text" disabled={busy} onClick={() => send({ action: "remove" }, "AI 연결과 키를 지웠어요.")}>연결 지우기</button>}
      </div>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"} style={{ margin: 0 }}>{msg.text}</p>}
    </form>
  );
}
