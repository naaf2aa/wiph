"use client";

import Link from "next/link";
import { useState } from "react";
import { useT } from "@/i18n/client";

type Item = { key: string; title: string; href: string; where: string; at: string };

export function SavedList({ items }: { items: Item[] }) {
  const t = useT("public");
  const [list, setList] = useState(items);
  const [msg, setMsg] = useState("");
  if (!list.length) return <div className="empty"><span>{t("savedList.noSavedPostsYet")}</span></div>;
  return (
    <>
      {msg && <p className="hint" role="status">{msg}</p>}
      <ul className="saved-list">
        {list.map((i) => (
          <li key={i.key}>
            <Link href={i.href}><b>{i.title}</b><span className="hint">{i.where} · <span className="num">{i.at}</span> {t("common.save")}</span></Link>
            <button type="button" className="btn quiet" onClick={async () => {
              const r = await fetch("/api/me/saved", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: i.key, on: false }) });
              if (r.ok) { setList((l) => l.filter((x) => x.key !== i.key)); setMsg(t("savedList.removed", { title: i.title })); }
            }}>{t("boardForm.remove")}</button>
          </li>
        ))}
      </ul>
    </>
  );
}
