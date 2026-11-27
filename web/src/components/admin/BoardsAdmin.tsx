"use client";

import { BOARD_KINDS, type BoardKind } from "@/lib/board-kind";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";

type B = { id: string; name: string; desc: string; write: string; secret: boolean; files: boolean; menu: boolean; count: number; last: number; group: string; kind: BoardKind };
type G = { id: string; label: string };
const GRADES: [string, string][] = [["new", "새내기"], ["member", "정회원"], ["staff", "운영진"], ["admin", "관리자"]];

async function send(url: string, method: string, body: unknown) {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: "서버 응답을 읽지 못했어요." })) as Promise<{ ok?: boolean; error?: string }>;
}

/* 게시판 만들기·설정, 메뉴 묶음 이름. 공지는 관리 > 공지, 읽기·쓰기·AI 권한은 관리 > 권한 */
export function BoardsAdmin({ boards, isAdmin, groupLabel, groups }: { boards: B[]; isAdmin: boolean; groupLabel: string; groups: G[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [nb, setNb] = useState({ name: "", id: "", desc: "", write: "member", secret: false, files: true, menu: true, kind: "list" as BoardKind });
  const [del, setDel] = useState<{ id: string; typed: string } | null>(null);
  const done = (r: { error?: string }, ok: string) => { setMsg(r.error ? { text: r.error, err: true } : { text: ok }); if (!r.error) router.refresh(); return !r.error; };
  const upd = async (id: string, f: Record<string, unknown>, ok: string) => done(await send("/api/admin/boards", "POST", { action: "update", id, ...f }), ok);
  const [label, setLabel] = useState(groupLabel);
  const [names, setNames] = useState<Record<string, string>>(Object.fromEntries(groups.map((g) => [g.id, g.label])));
  const [newGroup, setNewGroup] = useState("");
  const areaName = (gid: string) => (gid && groups.find((g) => g.id === gid)?.label) || label.trim() || "게시판";
  const inArea = (gid: string) => boards.filter((b) => (gid ? b.group === gid : !b.group || !groups.some((g) => g.id === b.group))).length;
  const api = (body: Record<string, unknown>) => send("/api/admin/boards", "POST", body);
  return (
    <>
      {msg && <p className={msg.err ? "err" : "hint"} role={msg.err ? "alert" : "status"}>{msg.text}</p>}
      {isAdmin && (
        <section className="admin-box">
          <h2>게시판 영역</h2>
          <p className="hint">영역마다 메인 메뉴에 묶음이 하나씩 생기고, 그 아래에 게시판이 모여요. 예: 커뮤니티(자유게시판·질문과 답), 스터디(자료실·후기). 메뉴 순서는 메뉴·카테고리에서 바꿔요.</p>
          <ul className="area-list">
            <li>
              <input type="text" value={label} maxLength={12} placeholder="게시판" aria-label="기본 영역 이름" onChange={(e) => setLabel(e.target.value)} />
              <span className="hint">기본 영역 · 게시판 {inArea("")}개</span>
              <button type="button" className="btn" onClick={async () => done(await api({ action: "groupLabel", label }), `기본 영역 이름을 '${label.trim() || "게시판"}'으로 바꿨어요.`)}>이름 저장</button>
              <span aria-hidden="true" />
            </li>
            {groups.map((g) => (
              <li key={g.id}>
                <input type="text" value={names[g.id] ?? ""} maxLength={12} aria-label={`${g.label} 영역 이름`} onChange={(e) => setNames({ ...names, [g.id]: e.target.value })} />
                <span className="hint">게시판 {inArea(g.id)}개</span>
                <button type="button" className="btn" onClick={async () => done(await api({ action: "groupRename", group: g.id, label: names[g.id] }), "영역 이름을 바꿨어요.")}>이름 저장</button>
                <button type="button" className="btn quiet danger-text" disabled={inArea(g.id) > 0} title={inArea(g.id) ? "게시판을 다른 영역으로 옮긴 뒤 지울 수 있어요" : undefined} onClick={async () => done(await api({ action: "groupDelete", group: g.id }), `'${g.label}' 영역을 지웠어요.`)}>지우기</button>
              </li>
            ))}
          </ul>
          <form className="area-add" noValidate onSubmit={async (e) => { e.preventDefault(); if (done(await api({ action: "groupAdd", label: newGroup }), `'${newGroup.trim()}' 영역을 만들었어요. 아래 표에서 게시판을 옮겨 주세요.`)) setNewGroup(""); }}>
            <input type="text" value={newGroup} maxLength={12} placeholder="새 영역 이름 (예: 스터디)" aria-label="새 영역 이름" onChange={(e) => setNewGroup(e.target.value)} />
            <button type="submit" className="btn solid" disabled={!newGroup.trim()}>영역 더하기</button>
          </form>
        </section>
      )}
      <section className="admin-box">
      <h2>게시판 목록</h2>
      {boards.length > 0 ? (
        <div className="atable-wrap"><table className="atable">
          <thead><tr><th>게시판</th><th>영역</th><th>종류</th><th>주소</th><th className="r">글</th><th className="r">마지막 번호</th><th>비밀글</th><th>첨부</th><th>메뉴</th>{isAdmin && <th className="r"><span hidden>작업</span></th>}</tr></thead>
          <tbody>
            {boards.map((b) => (
              <Fragment key={b.id}>
              <tr>
                <td><b>{b.name}</b></td>
                <td>{isAdmin && groups.length > 0 ? <select value={groups.some((g) => g.id === b.group) ? b.group : ""} aria-label={`${b.name} 영역`} onChange={(e) => upd(b.id, { group: e.target.value }, `${b.name}을(를) '${areaName(e.target.value)}' 영역으로 옮겼어요.`)}><option value="">{label.trim() || "게시판"}</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select> : areaName(b.group)}</td>
                <td>{isAdmin ? <select value={b.kind} aria-label={`${b.name} 종류`} onChange={(e) => upd(b.id, { kind: e.target.value }, `${b.name}을(를) '${BOARD_KINDS.find(([k]) => k === e.target.value)?.[1]}' 게시판으로 바꿨어요.`)}>{BOARD_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : BOARD_KINDS.find(([k]) => k === b.kind)?.[1]}</td>
                <td className="muted">/board/{b.id}</td><td className="r">{b.count}</td><td className="r">{b.last || "-"}</td>
                <td><label className="check"><input type="checkbox" checked={b.secret} disabled={!isAdmin} onChange={(e) => upd(b.id, { secret: e.target.checked }, "비밀글 설정을 바꿨어요.")} />허용</label></td>
                <td><label className="check"><input type="checkbox" checked={b.files} disabled={!isAdmin} onChange={(e) => upd(b.id, { files: e.target.checked }, "첨부 설정을 바꿨어요.")} />허용</label></td>
                <td><label className="check"><input type="checkbox" checked={b.menu} disabled={!isAdmin} onChange={(e) => upd(b.id, { menu: e.target.checked }, e.target.checked ? "메뉴에 보이게 했어요." : "메뉴에서 숨겼어요.")} />표시</label></td>
                {isAdmin && <td className="r">{del?.id !== b.id && <button type="button" className="btn quiet danger-text" onClick={() => setDel({ id: b.id, typed: "" })}>지우기</button>}</td>}
              </tr>
              {del?.id === b.id && (
                <tr className="confirm-row"><td colSpan={9}>
                  <form className="inline-confirm" noValidate onSubmit={async (e) => {
                    e.preventDefault();
                    if (done(await send("/api/admin/boards", "POST", { action: "delete", id: b.id, confirm: del.typed }), `${b.name} 게시판을 지웠어요.`)) setDel(null);
                  }}>
                    <span>{b.count > 0 ? <>글 {b.count}개와 댓글·추천·이 게시판 공지가 모두 지워지고 되돌릴 수 없어요. 지우려면 게시판 이름 <b>{b.name}</b>을 써 주세요.</> : <>{b.name} 게시판을 지울까요? 글이 없어요.</>}</span>
                    {b.count > 0 && <input type="text" value={del.typed} onChange={(e) => setDel({ ...del, typed: e.target.value })} aria-label="확인용 게시판 이름" placeholder={b.name} autoFocus style={{ maxWidth: 200 }} />}
                    <button type="submit" className="btn danger" disabled={b.count > 0 && del.typed.trim() !== b.name}>지우기</button>
                    <button type="button" className="btn quiet" onClick={() => setDel(null)}>취소</button>
                  </form>
                </td></tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table></div>
      ) : <div className="empty"><span>아직 게시판이 없어요. 아래에서 첫 게시판을 만들어 보세요.</span></div>}
      </section>

      {isAdmin && <section className="admin-box">
        <h2>새 게시판</h2>
        <form className="form-grid" noValidate onSubmit={async (e) => { e.preventDefault(); if (done(await send("/api/admin/boards", "POST", { action: "create", ...nb }), `${nb.name} 게시판을 만들었어요. 메뉴의 게시판 묶음에 붙었어요.`)) setNb({ ...nb, name: "", id: "", desc: "" }); }}>
          <div className="form-row">
            <label className="field"><span>이름</span><input type="text" value={nb.name} maxLength={20} placeholder="예: 자유게시판" onChange={(e) => setNb({ ...nb, name: e.target.value })} /></label>
            <label className="field"><span>주소</span><input type="text" value={nb.id} maxLength={64} placeholder="예: free" onChange={(e) => setNb({ ...nb, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} /><small className="hint">영문 소문자, 숫자, 하이픈. 만든 뒤 바꿀 수 없어요.</small></label>
          </div>
          <label className="field"><span>한 줄 설명</span><input type="text" value={nb.desc} maxLength={120} placeholder="예: 영상과 만들기에 관한 이야기를 자유롭게 나눠요." onChange={(e) => setNb({ ...nb, desc: e.target.value })} /></label>
          <div className="form-row">
            <label className="field"><span>종류</span><select value={nb.kind} onChange={(e) => setNb({ ...nb, kind: e.target.value as BoardKind })}>{BOARD_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><small className="hint">갤러리는 글의 첫 사진을 바둑판으로 보여 줘요(첨부가 켜져요). 질문은 글쓴이가 답 하나를 채택할 수 있어요.</small></label>
            <label className="field"><span>글쓰기 가능 등급(처음 값)</span><select value={nb.write} onChange={(e) => setNb({ ...nb, write: e.target.value })}>{GRADES.map(([v, l]) => <option key={v} value={v}>{l} 이상</option>)}</select></label>
            <div className="field"><span>기능</span>
              <label className="check"><input type="checkbox" checked={nb.secret} onChange={(e) => setNb({ ...nb, secret: e.target.checked })} />비밀글 허용</label>
              <label className="check"><input type="checkbox" checked={nb.files} onChange={(e) => setNb({ ...nb, files: e.target.checked })} />사진·파일 첨부 허용</label>
              <label className="check"><input type="checkbox" checked={nb.menu} onChange={(e) => setNb({ ...nb, menu: e.target.checked })} />메뉴에 표시</label>
            </div>
          </div>
          <div className="actions" style={{ justifyContent: "flex-start" }}><button type="submit" className="btn solid">게시판 만들기</button></div>
        </form>
      </section>}

    </>
  );
}
