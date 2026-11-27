"use client";

import { useState } from "react";
import type { Install } from "@/lib/installs";

const TYPE: Record<string, string> = { blog: "블로그", community: "커뮤니티", mixed: "혼합" };
const day = (iso: string) => (iso ? iso.slice(0, 10).replace(/-/g, ".") : "-");

/* 설치 현황 표: 위에 합계와 버전별 수, 아래에 설치마다 한 줄. 우리 사이트(데모·시험)는 기본으로 숨긴다 */
export function InstallsTable({ rows, now }: { rows: Install[]; now: number }) {
  const [showOurs, setShowOurs] = useState(false);
  const list = rows.filter((r) => showOurs || !r.ours);
  const others = rows.filter((r) => !r.ours);
  const byVer = Object.entries(others.reduce<Record<string, number>>((m, r) => ({ ...m, [r.version || "?"]: (m[r.version || "?"] ?? 0) + 1 }), {})).sort((a, b) => b[0].localeCompare(a[0], undefined, { numeric: true }));
  const week = others.filter((r) => now - Date.parse(r.firstAt) < 7 * 86400000).length;
  return (
    <div className="inst">
      <div className="sub-counts">
        <div><b className="num">{others.length}</b><span>설치(우리 사이트 빼고)</span></div>
        <div><b className="num">{week}</b><span>최근 7일 새 설치</span></div>
        <div><b className="num">{rows.length - others.length}</b><span>우리 사이트(데모·시험)</span></div>
      </div>
      {byVer.length > 0 && <p className="hint">버전별: {byVer.map(([v, n]) => `${v} ${n}곳`).join(" · ")}</p>}
      <label className="check"><input type="checkbox" checked={showOurs} onChange={(e) => setShowOurs(e.target.checked)} />우리 사이트(데모·시험 스택)도 보기</label>
      {list.length ? (
        <div className="dm-scroll"><table className="dm-table inst-table">
          <thead><tr><th>주소</th><th>형태</th><th>버전</th><th>글</th><th>게시판</th><th>처음</th><th>마지막</th></tr></thead>
          <tbody>{list.map((r) => (
            <tr key={r.id} className={r.ours ? "ours" : undefined}>
              <td>{/\.(invalid|local)$/.test(r.domain) || !r.domain ? <span className="hint">{r.domain || "(주소 없음)"}</span> : <a href={`https://${r.domain}`} target="_blank" rel="noopener noreferrer">{r.domain}</a>}{r.ours && <span className="hint"> · 우리</span>}</td>
              <td>{TYPE[r.siteType] ?? r.siteType ?? "-"}</td>
              <td className="num">{r.version || "-"}</td>
              <td className="num">{r.counts.posts ?? "-"}</td>
              <td className="num">{r.counts.boards ?? "-"}</td>
              <td className="num">{day(r.firstAt)}</td>
              <td className="num">{day(r.lastAt)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <p className="hint">{rows.length ? "우리 사이트 말고는 아직 설치 보고가 없어요." : "아직 설치 보고가 없어요."}</p>}
    </div>
  );
}
