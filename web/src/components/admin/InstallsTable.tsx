"use client";

import { useState } from "react";
import type { Install } from "@/lib/installs";
import { useT } from "@/i18n/client";

const TYPES = ["blog", "community", "mixed"] as const;
const day = (iso: string) => (iso ? iso.slice(0, 10).replace(/-/g, ".") : "-");

/* 설치 현황 표: 위에 합계와 버전별 수, 아래에 설치마다 한 줄. 우리 사이트(데모·시험)는 기본으로 숨긴다 */
export function InstallsTable({ rows, now }: { rows: Install[]; now: number }) {
  const t = useT("admin");
  const [showOurs, setShowOurs] = useState(false);
  const list = rows.filter((r) => showOurs || !r.ours);
  const others = rows.filter((r) => !r.ours);
  const byVer = Object.entries(others.reduce<Record<string, number>>((m, r) => ({ ...m, [r.version || "?"]: (m[r.version || "?"] ?? 0) + 1 }), {})).sort((a, b) => b[0].localeCompare(a[0], undefined, { numeric: true }));
  const week = others.filter((r) => now - Date.parse(r.firstAt) < 7 * 86400000).length;
  return (
    <div className="inst">
      <div className="sub-counts">
        <div><b className="num">{others.length}</b><span>{t("installsTable.installsExcludingOurs")}</span></div>
        <div><b className="num">{week}</b><span>{t("installsTable.newInstallsInThe")}</span></div>
        <div><b className="num">{rows.length - others.length}</b><span>{t("installsTable.ourSitesDemoTest")}</span></div>
      </div>
      {byVer.length > 0 && <p className="hint">{t("installsTable.byVersion")} {byVer.map(([v, n]) => t("installsTable.text", { v, n })).join(" · ")}</p>}
      <label className="check"><input type="checkbox" checked={showOurs} onChange={(e) => setShowOurs(e.target.checked)} />{t("installsTable.alsoShowOurSites")}</label>
      {list.length ? (
        <div className="dm-scroll"><table className="dm-table inst-table">
          <thead><tr><th>{t("adminPages.address")}</th><th>{t("installsTable.type")}</th><th>{t("updateAdmin.version")}</th><th>{t("admin.posts")}</th><th>{t("adminBoards.boards")}</th><th>{t("installsTable.first")}</th><th>{t("installsTable.last")}</th></tr></thead>
          <tbody>{list.map((r) => (
            <tr key={r.id} className={r.ours ? "ours" : undefined}>
              <td>{/\.(invalid|local)$/.test(r.domain) || !r.domain ? <span className="hint">{r.domain || t("installsTable.noAddress")}</span> : <a href={`https://${r.domain}`} target="_blank" rel="noopener noreferrer">{r.domain}</a>}{r.ours && <span className="hint"> {t("installsTable.ours")}</span>}</td>
              <td>{(TYPES as readonly string[]).includes(r.siteType ?? "") ? t(`siteType.${r.siteType as (typeof TYPES)[number]}`) : r.siteType ?? "-"}</td>
              <td className="num">{r.version || "-"}</td>
              <td className="num">{r.counts.posts ?? "-"}</td>
              <td className="num">{r.counts.boards ?? "-"}</td>
              <td className="num">{day(r.firstAt)}</td>
              <td className="num">{day(r.lastAt)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <p className="hint">{rows.length ? t("installsTable.noInstallReportsYet") : t("installsTable.noInstallReportsYet2")}</p>}
    </div>
  );
}
