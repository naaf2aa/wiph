"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PromoteRule } from "@/lib/settings";

/* 새내기 → 정회원 자동 승급 규칙. 꺼 두어도 댓글 수와 첫 댓글 시각은 계속 쌓여서, 나중에 켜면 지난 활동까지 따진다. */
export function PromoteForm({ rule }: { rule: PromoteRule }) {
  const router = useRouter();
  const [r, setR] = useState(rule);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setMsg(null);
    const res = await fetch("/api/admin/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ promote: r }) });
    const j = (await res.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }))) as { error?: string };
    setBusy(false);
    if (j.error) { setMsg({ text: j.error, err: true }); return; }
    setMsg({ text: r.on ? `켰어요. 첫 댓글로부터 ${r.days}일이 지나고 댓글이 ${r.comments}개 이상이면, 다음 댓글이나 로그인 때 정회원이 돼요.` : "꺼 두었어요. 승급은 직접 바꿔 주세요." });
    router.refresh();
  };
  return (
    <form className="promote" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label className="check"><input type="checkbox" checked={r.on} onChange={(e) => setR({ ...r, on: e.target.checked })} />새내기를 자동으로 정회원으로 올리기</label>
      <div className="promote-rule" aria-disabled={!r.on}>
        <span>첫 댓글을 단 날로부터</span>
        <input type="number" inputMode="numeric" min={0} max={365} value={r.days} onChange={(e) => setR({ ...r, days: Number(e.target.value) })} aria-label="첫 댓글 뒤 지나야 하는 날 수" />
        <span>일 뒤, 댓글</span>
        <input type="number" inputMode="numeric" min={1} max={1000} value={r.comments} onChange={(e) => setR({ ...r, comments: Number(e.target.value) })} aria-label="필요한 댓글 수" />
        <span>개 이상</span>
      </div>
      <div className="btn-row"><button type="submit" className="btn solid" disabled={busy}>{busy ? "저장하는 중…" : "규칙 저장"}</button></div>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"} style={{ margin: 0 }}>{msg.text}</p>}
    </form>
  );
}
