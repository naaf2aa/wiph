"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

type P = "claude" | "openai" | "gemini";
type Info = { name: string; defaultModel: string; keyUrl: string };

/* 내 정보 > AI 연결: 서비스·모델·내 API 키. 키는 서버에서 암호화해 저장하고, 다시 보여 주지 않는다(끝 4자리만). */
export function AiSettings({ providers, current }: { providers: Record<P, Info>; current: { provider: P; model: string; keyHint?: string } | null }) {
  const t = useT("admin");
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
    if (!r.ok) { setMsg({ text: j.error ?? t("common.saveFail"), err: true }); return; }
    setKey(""); setMsg({ text: ok }); router.refresh();
  };
  return (
    <form className="form-grid" noValidate onSubmit={(e) => { e.preventDefault(); send({ action: "config", provider, model, key }, t("aiSettings.savedYouCanUse")); }}>
      <p className="lead">{t("aiSettings.withYourOwnApi")}</p>
      <div className="field"><span>{t("aiSettings.service")}</span>
        <div className="seg" role="radiogroup" aria-label={t("aiSettings.aiService")}>
          {(Object.keys(providers) as P[]).map((p) => (
            <label key={p}><input type="radio" name="aiprov" checked={provider === p} onChange={() => { setProvider(p); setModel(p === current?.provider ? current.model : providers[p].defaultModel); }} /><span>{providers[p].name}</span></label>
          ))}
        </div>
      </div>
      <label className="field"><span>{t("aiSettings.model")}</span><input type="text" value={model} maxLength={80} onChange={(e) => setModel(e.target.value)} />
        <small className="hint">{t("aiSettings.theDefaultIsWhen", { defaultModel: providers[provider].defaultModel })}</small>
      </label>
      <label className="field"><span>{t("aiSettings.apiKey")}</span><input type="password" autoComplete="off" value={key} placeholder={current?.keyHint && provider === current.provider ? t("aiSettings.savedEnterOnlyTo", { keyHint: current.keyHint }) : t("aiSettings.apiKey")} onChange={(e) => setKey(e.target.value)} />
        <small className="hint">{rich(t("aiSettings.createAKeyAt"), { a: <a href={providers[provider].keyUrl} target="_blank" rel="noreferrer">{t("aiSettings.console", { name: providers[provider].name })}</a> })}</small>
      </label>
      <div className="btn-row">
        <button type="submit" className="btn solid" disabled={busy}>{busy ? t("common.saving") : t("common.save")}</button>
        {current && <button type="button" className="btn quiet danger-text" disabled={busy} onClick={() => send({ action: "remove" }, t("aiSettings.removedTheAiConnection"))}>{t("aiSettings.removeConnection")}</button>}
      </div>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"} style={{ margin: 0 }}>{msg.text}</p>}
    </form>
  );
}
