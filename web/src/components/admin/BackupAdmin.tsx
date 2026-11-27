"use client";

import { useRef, useState } from "react";

/* 관리 > 백업: 내려받기, 백업 파일로 되돌리기(워드프레스에서 옮긴 파일도 같은 형식). */
export function BackupAdmin({ telemetry, updateCheck }: { telemetry: boolean; updateCheck: boolean }) {
  const [tele, setTele] = useState(telemetry);
  const [upd, setUpd] = useState(updateCheck);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [confirm, setConfirm] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function download() {
    setBusy(true); setMsg({ text: "백업을 만드는 중이에요…" });
    try {
      const r = await fetch("/api/admin/backup");
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "백업을 만들지 못했어요."); }
      const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "backup.json";
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a"); a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMsg({ text: `${name} 파일을 내려받았어요.` });
    } catch (e) { setMsg({ text: (e as Error).message, err: true }); }
    setBusy(false);
  }

  async function restore() {
    if (!file) return;
    setBusy(true); setConfirm(false); setMsg({ text: "파일을 올리는 중이에요…" });
    try {
      const prep = await fetch("/api/admin/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "upload", size: file.size }) });
      const p = await prep.json();
      if (!prep.ok) throw new Error(p.error);
      const fd = new FormData();
      Object.entries(p.fields as Record<string, string>).forEach(([k, v]) => fd.append(k, v));
      fd.append("file", file);
      const up = await fetch(p.url, { method: "POST", body: fd });
      if (!up.ok) throw new Error("파일을 올리지 못했어요.");
      setMsg({ text: "되돌리는 중이에요. 글이 많으면 시간이 걸려요…" });
      const r = await fetch("/api/admin/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore", key: p.key }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setMsg({ text: `항목 ${j.written}개를 되돌렸어요.${j.skipped ? ` 백업 대상이 아닌 항목 ${j.skipped}개는 건너뛰었어요.` : ""}` });
      setFile(null); if (input.current) input.current.value = "";
    } catch (e) { setMsg({ text: (e as Error).message || "되돌리지 못했어요.", err: true }); }
    setBusy(false);
  }

  return (
    <>
      <h1>백업</h1>
      <p className="lead">사이트 내용을 파일 하나로 내려받거나, 백업 파일로 되돌려요. 회원 정보와 사진 파일은 서버에 그대로 있어요.</p>
      <section className="field admin-box">
        <h2>백업 내려받기</h2>
        <p className="lead">글, 댓글, 카테고리, 메뉴, 페이지, 게시판, 공지, 사진 정보, 사이트 설정을 JSON 파일 하나로 받아요. 회원 정보와 로그인 기록은 넣지 않아요. 사진 파일 자체는 서버(S3)에 그대로 있어요.</p>
        <div className="btn-row"><button type="button" className="btn solid" disabled={busy} onClick={download}>백업 내려받기</button></div>
      </section>
      <section className="field admin-box">
        <h2>백업으로 되돌리기</h2>
        <p className="lead">백업 파일의 내용을 덮어써 넣어요. 같은 주소의 글은 백업 때 내용으로 바뀌고, 백업 뒤에 새로 쓴 글은 그대로 남아요. 워드프레스에서 옮긴 파일(scripts/import-wordpress.mjs로 만든 것)도 여기서 넣어요.</p>
        <input ref={input} type="file" accept="application/json,.json" disabled={busy} onChange={(e) => { setFile(e.target.files?.[0] ?? null); setConfirm(false); }} />
        {file && !confirm && <div className="btn-row"><button type="button" className="btn" disabled={busy} onClick={() => setConfirm(true)}>되돌리기</button></div>}
        {file && confirm && (
          <span className="inline-confirm">
            {file.name}의 내용으로 덮어써요. 계속할까요?
            <button type="button" className="btn danger" disabled={busy} onClick={restore}>덮어쓰기</button>
            <button type="button" className="btn quiet" onClick={() => setConfirm(false)}>그만두기</button>
          </span>
        )}
      </section>
      <section className="field admin-box">
        <h2>제작자와 연결</h2>
        <label className="check"><input type="checkbox" checked={upd} disabled={busy} onChange={async (e) => {
          const on = e.target.checked; setUpd(on);
          const r = await fetch("/api/admin/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ updateCheck: on }) });
          setMsg(r.ok ? { text: on ? "새 버전 알림을 켰어요." : "새 버전 알림을 껐어요." } : { text: "저장하지 못했어요.", err: true });
        }} />새 버전이 나오면 관리 화면에 알려요</label>
        <p className="hint">하루 한 번 제작자 사이트에 최신 버전만 물어봐요. 보내는 정보는 없어요.</p>
        <label className="check"><input type="checkbox" checked={tele} disabled={busy} onChange={async (e) => {
          const on = e.target.checked; setTele(on);
          const r = await fetch("/api/admin/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ telemetry: on }) });
          setMsg(r.ok ? { text: on ? "사용량 보내기를 켰어요." : "사용량 보내기를 껐어요." } : { text: "저장하지 못했어요.", err: true });
        }} />제작자에게 설치 사실과 익명 사용량을 보내요</label>
        <p className="hint">보내는 것: 설치 번호(무작위), 버전, 사이트 주소, 운영 형태, 글·카테고리·게시판 개수. 회원 정보와 글 내용은 보내지 않아요.</p>
      </section>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
    </>
  );
}
