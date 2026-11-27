"use client";

import Link from "next/link";
import { useState } from "react";

type Item = { key: string; title: string; href: string; where: string; at: string };

export function SavedList({ items }: { items: Item[] }) {
  const [list, setList] = useState(items);
  const [msg, setMsg] = useState("");
  if (!list.length) return <div className="empty"><span>아직 저장한 글이 없어요. 글 아래 &ldquo;저장&rdquo;을 누르면 여기에 모여요.</span></div>;
  return (
    <>
      {msg && <p className="hint" role="status">{msg}</p>}
      <ul className="saved-list">
        {list.map((i) => (
          <li key={i.key}>
            <Link href={i.href}><b>{i.title}</b><span className="hint">{i.where} · <span className="num">{i.at}</span> 저장</span></Link>
            <button type="button" className="btn quiet" onClick={async () => {
              const r = await fetch("/api/me/saved", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: i.key, on: false }) });
              if (r.ok) { setList((l) => l.filter((x) => x.key !== i.key)); setMsg(`'${i.title}'을 뺐어요.`); }
            }}>빼기</button>
          </li>
        ))}
      </ul>
    </>
  );
}
