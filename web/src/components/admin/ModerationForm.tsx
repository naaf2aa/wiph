"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ModSettings } from "@/lib/moderation";

/* 관리 > 신고 > 자동 걸러내기 */
export function ModerationForm({ init }: { init: ModSettings }) {
  const router = useRouter();
  const [m, setM] = useState({ ...init, words: init.words.join("\n") });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  return (
    <form className="form-grid mod-form" noValidate onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setMsg(null);
      const r = await fetch("/api/admin/moderation", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(m) });
      const j = await r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." }));
      setBusy(false);
      setMsg(r.ok ? { text: `저장했어요. 금칙어 ${j.count}개.` } : { text: j.error, err: true }); if (r.ok) router.refresh();
    }}>
      <label className="check"><input type="checkbox" checked={m.on} onChange={(e) => setM({ ...m, on: e.target.checked })} />자동 걸러내기 쓰기 (게시판 글, 댓글, 쪽지. 운영진·관리자는 걸러내지 않아요)</label>
      <label className="field"><span>금칙어</span>
        <textarea rows={5} value={m.words} disabled={!m.on} placeholder={"한 줄에 하나씩, 두 글자 이상\n예: 무료 상담\n카톡 문의"} onChange={(e) => setM({ ...m, words: e.target.value })} />
        <small className="hint">띄어쓰기와 기호를 빼고 비교해요. &lsquo;무료상담&rsquo;을 넣으면 &lsquo;무료 상담&rsquo;, &lsquo;무.료.상.담&rsquo;도 걸려요. 걸리면 올라가지 않고 쓴 사람에게 고쳐 달라고 알려요.</small>
      </label>
      <div className="form-row">
        <label className="field"><span>새내기 링크</span>
          <select value={m.newLinks} disabled={!m.on} onChange={(e) => setM({ ...m, newLinks: Number(e.target.value) })}>
            <option value={0}>넣을 수 없음</option><option value={1}>글 하나에 1개까지</option><option value={2}>2개까지</option><option value={3}>3개까지</option><option value={5}>5개까지</option><option value={-1}>제한 없음</option>
          </select>
          <small className="hint">광고 글은 대부분 갓 가입한 계정이 링크를 여러 개 넣어요.</small>
        </label>
        <div className="field"><span>도배</span>
          <label className="check"><input type="checkbox" checked={m.dup} disabled={!m.on} onChange={(e) => setM({ ...m, dup: e.target.checked })} />같은 내용을 10분 안에 다시 올리지 못하게</label>
        </div>
      </div>
      <div className="btn-row"><button type="submit" className="btn solid" disabled={busy}>{busy ? "저장하는 중…" : "저장"}</button>{msg && <span className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</span>}</div>
    </form>
  );
}
