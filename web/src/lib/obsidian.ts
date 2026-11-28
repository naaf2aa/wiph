/* Obsidian 노트(마크다운) → 이 블로그의 마크다운(브라우저에서 씀).
   - 머리말(--- … ---)에서 title, date/created, tags를 읽는다
   - [[노트|별칭]] → 별칭, [[노트]] → 노트 이름, ![[그림.png]] / ![](그림.png) → 사진(올린 뒤 photo:번호)
   - %%주석%% 지우기, ==강조== → **강조**, 블록 id(^abc) 지우기, 콜아웃 > [!note] 제목 → > **제목** */
export type Note = { title: string; date?: string; tags: string[]; body: string; images: string[] };
const IMG = /\.(png|jpe?g|webp|heic|heif)$/i;

export function parseNote(fileName: string, text: string): Note {
  let body = text.replace(/^﻿/, "");
  const fm: Record<string, string> = {};
  const tags: string[] = [];
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(body);
  if (m) {
    body = body.slice(m[0].length);
    let listKey = "";
    for (const line of m[1].split(/\r?\n/)) {
      const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
      if (kv) { listKey = kv[1].toLowerCase(); fm[listKey] = kv[2].trim().replace(/^["']|["']$/g, ""); continue; }
      const li = /^\s*-\s+(.+)$/.exec(line);
      if (li && (listKey === "tags" || listKey === "tag")) tags.push(li[1].trim().replace(/^#/, ""));
    }
    if (fm.tags && fm.tags.startsWith("[")) tags.push(...fm.tags.slice(1, -1).split(",").map((t) => t.trim().replace(/^["'#]|["']$/g, "")).filter(Boolean));
    else if (fm.tags) tags.push(...fm.tags.split(/[,\s]+/).map((t) => t.replace(/^#/, "")).filter(Boolean));
  }
  const images: string[] = [];
  const addImg = (name: string) => { const n = decodeURIComponent(name.split("|")[0].split("#")[0].trim()); if (IMG.test(n) && !images.includes(n)) images.push(n); return n; };
  body = body
    .replace(/%%[\s\S]*?%%/g, "")
    .replace(/!\[\[([^\]]+)\]\]/g, (all, inner: string) => { const n = inner.split("|")[0].trim(); return IMG.test(n) ? `\n\n@@IMG:${addImg(inner)}@@\n\n` : `*(노트 「${n.replace(/\.md$/, "")}」 포함)*`; }) // Obsidian 가져오기 i18n-ok
    .replace(/!\[[^\]]*\]\((?!https?:)([^)\s]+)(?:\s+"[^"]*")?\)/g, (all, p: string) => (IMG.test(decodeURIComponent(p)) ? `\n\n@@IMG:${addImg(p.split("/").pop()!)}@@\n\n` : all))
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, (_, n: string) => n.split("#")[0].replace(/\.md$/, ""))
    .replace(/==([^=\n]+)==/g, "**$1**")
    .replace(/\s\^[\w-]{4,}$/gm, "")
    .replace(/^>\s*\[!(\w+)\][+-]?\s*(.*)$/gm, (_, kind: string, t: string) => `> **${t || kind}**`)
    .replace(/\n{3,}/g, "\n\n").trim();
  const h1 = /^#\s+(.+)$/m.exec(body);
  const title = (fm.title || h1?.[1] || fileName.replace(/\.md$/i, "")).trim().slice(0, 80);
  if (h1 && h1[1].trim() === title) body = body.replace(h1[0], "").trim();
  return { title, date: fm.date || fm.created || undefined, tags, body, images };
}
