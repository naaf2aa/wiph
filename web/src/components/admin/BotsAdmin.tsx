"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/i18n/client";
import { rich } from "@/i18n/rich";

type Bot = { sub: string; nick: string; grade: string; persona: string; active: boolean; joined: string; comments: number };
const PERSONAS = ["positive", "question", "critic"] as const;
type PersonaId = (typeof PERSONAS)[number];
const isPersona = (k: string): k is PersonaId => (PERSONAS as readonly string[]).includes(k);
const GRADES = ["new", "member", "staff"] as const;

/* 관리 > 회원 > AI 회원 */
export function BotsAdmin({ bots, settings, aiName }: { bots: Bot[]; settings: { on: boolean; perPost: number; perDay: number; mine: boolean }; aiName: string | null }) {
  const tp = useT("public");
  const personaName = (k: string) => (isPersona(k) ? t(`persona.${k}.name`) : k);
  const t = useT("admin");
  const router = useRouter();
  const [s, setS] = useState(settings);
  const [nb, setNb] = useState({ persona: "positive", grade: "member" });
  const [del, setDel] = useState<{ sub: string; drop: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const api = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/bots", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: t("common.badResponse") }));
    setBusy(false);
    if (!r.ok) { setMsg({ text: j.error, err: true }); return null; }
    setMsg({ text: typeof ok === "string" ? ok.replace("{nick}", j.bot?.nick ?? "") : ok }); router.refresh(); return j;
  };
  return (
    <div className="bots">
      <p className="hint">{rich(t("botsAdmin.aiMembersAreMembers"), { span: <span className="bot-badge">{t("adminMembers.aiMembers")}</span> })}</p>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}

      <div className="bots-set">
        <label className="check"><input type="checkbox" checked={s.on} disabled={busy || (!aiName && !s.on)} onChange={(e) => setS({ ...s, on: e.target.checked })} />{t("botsAdmin.turnOnAiMember")}</label>
        <label>{t("botsAdmin.perPostUpTo")} <select value={s.perPost} onChange={(e) => setS({ ...s, perPost: Number(e.target.value) })}>{[1, 2, 3].map((n) => <option key={n} value={n}>{t("botsAdmin.text", { n })}</option>)}</select>{t("botsAdmin.members")}</label>
        <label>{t("botsAdmin.perDayUpTo")} <select value={s.perDay} onChange={(e) => setS({ ...s, perDay: Number(e.target.value) })}>{[5, 10, 20, 50].map((n) => <option key={n} value={n}>{t("homeAdmin.text", { n })}</option>)}</select>{t("botsAdmin.members")}</label>
        <button type="button" className="btn solid" disabled={busy} onClick={() => api({ action: "settings", ...s }, s.on ? t("botsAdmin.turnedOnTheyllComment") : t("adsAdmin.saved"))}>{t("common.save")}</button>
      </div>
      <p className="hint">{aiName ? <>{t("botsAdmin.keyUsed")} {aiName} {t("botsAdmin.theKeyOfThe")}{settings.on && !settings.mine ? t("botsAdmin.turnedOnByAnother") : ""}</> : t("botsAdmin.cantTurnOnWithout")}</p>

      {bots.length ? (
        <div className="atable-wrap"><table className="atable">
          <thead><tr><th>{t("menuAdmin.name")}</th><th>{t("botsAdmin.personality")}</th><th>{t("botsAdmin.grade")}</th><th className="r">{t("access.col.comment")}</th><th>{t("botsAdmin.activity")}</th><th className="r"><span hidden>{t("menuAdmin.actions")}</span></th></tr></thead>
          <tbody>
            {bots.map((b) => (
              <tr key={b.sub}>
                <td><b>{b.nick}</b> <span className="bot-badge">{t("adminMembers.aiMembers")}</span></td>
                <td><select value={b.persona} aria-label={t("botsAdmin.personality2", { nick: b.nick })} onChange={(e) => api({ action: "update", sub: b.sub, persona: e.target.value }, t("botsAdmin.changedSPersonality", { nick: b.nick }))}>{PERSONAS.map((k) => <option key={k} value={k}>{t(`persona.${k}.name`)}</option>)}</select></td>
                <td><select value={b.grade} aria-label={t("botsAdmin.grade2", { nick: b.nick })} onChange={(e) => api({ action: "update", sub: b.sub, grade: e.target.value }, t("botsAdmin.changedSGrade", { nick: b.nick }))}>{GRADES.map((k) => <option key={k} value={k}>{tp(`grade.${k}`)}</option>)}</select></td>
                <td className="r num">{b.comments}</td>
                <td><label className="check"><input type="checkbox" checked={b.active} onChange={(e) => api({ action: "update", sub: b.sub, active: e.target.checked }, e.target.checked ? t("botsAdmin.isActiveAgain", { nick: b.nick }) : t("botsAdmin.isResting", { nick: b.nick }))} />{b.active ? t("botsAdmin.activity") : t("botsAdmin.resting")}</label></td>
                <td className="r">{del?.sub === b.sub ? (
                  <span className="bots-del">
                    <label className="check"><input type="checkbox" checked={del.drop} onChange={(e) => setDel({ ...del, drop: e.target.checked })} />{t("botsAdmin.alsoDeleteTheirComments")}</label>
                    <button type="button" className="btn danger" disabled={busy} onClick={async () => { if (await api({ action: "remove", sub: b.sub, drop: del.drop }, `${t("botsAdmin.removed", { nick: b.nick })}${del.drop ? t("botsAdmin.theirCommentsWereDeleted") : t("botsAdmin.theirCommentsRemainAs")}`)) setDel(null); }}>{t("botsAdmin.remove")}</button>
                    <button type="button" className="btn quiet" onClick={() => setDel(null)}>{t("menuAdmin.cancel")}</button>
                  </span>
                ) : <button type="button" className="btn quiet danger-text" onClick={() => setDel({ sub: b.sub, drop: false })}>{t("botsAdmin.remove")}</button>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : <p className="hint">{t("botsAdmin.noAiMembersYet")}</p>}

      <div className="bots-new">
        <b>{t("botsAdmin.newAiMember")}</b>
        <select value={nb.persona} aria-label={t("botsAdmin.personality")} onChange={(e) => setNb({ ...nb, persona: e.target.value })}>{PERSONAS.map((k) => <option key={k} value={k}>{t(`persona.${k}.name`)}</option>)}</select>
        <select value={nb.grade} aria-label={t("botsAdmin.grade")} onChange={(e) => setNb({ ...nb, grade: e.target.value })}>{GRADES.map((k) => <option key={k} value={k}>{tp(`grade.${k}`)}</option>)}</select>
        <button type="button" className="btn" disabled={busy} onClick={() => api({ action: "create", ...nb }, t("botsAdmin.created", { personaName: personaName(nb.persona) }))}>{t("aiPanel.create")}</button>
        <span className="hint">{t("botsAdmin.namesAreGeneratedAt", { v: isPersona(nb.persona) ? t(`persona.${nb.persona}.desc`) : "" })}</span>
      </div>
    </div>
  );
}
