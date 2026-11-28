"use client";

import { Markdown } from "@tiptap/markdown";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Extension } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Paragraph from "@tiptap/extension-paragraph";
import Heading from "@tiptap/extension-heading";
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { EPhoto } from "./MediaPanel";
import { useT } from "@/i18n/client";

/* WYSIWYG 편집. 저장 형식은 그대로 마크다운이다(@tiptap/markdown으로 읽고 쓴다).
   사진은 본문에 ![](photo:번호)로 들어가므로, 화면에서만 번호를 실제 사진 주소로 바꿔 보여 준다. */

const photoUrl = (photos: Record<string, EPhoto>, src: string) => {
  const m = /^photo:(\w+)$/.exec(src);
  if (!m) return src;
  const p = photos[m[1]];
  return p?.key.startsWith("media/") ? `/${p.key}/1280.webp` : "";
};

/** 이미 그려진 사진의 주소를 지금 사진 목록으로 맞춘다(사진을 올린 직후에는 표가 아직 비어 있을 수 있다) */
function fixImages(editor: Editor, photos: Record<string, EPhoto>) {
  editor.view.dom.querySelectorAll<HTMLImageElement>('img[data-src^="photo:"]').forEach((img) => {
    const url = photoUrl(photos, img.dataset.src ?? "");
    if (url && img.getAttribute("src") !== url) img.setAttribute("src", url);
  });
}

export type RichHandle = { insertMarkdown: (md: string) => void };

// 사진 번호 → 주소 표를 편집기 안에 둔다(바깥 상태가 바뀌면 효과에서 갈아 끼운다)
const PhotoMap = Extension.create<object, { photos: Record<string, EPhoto> }>({
  name: "photoMap",
  addStorage: () => ({ photos: {} }),
  addCommands() {
    return { setPhotoMap: (photos: Record<string, EPhoto>) => ({ tr, dispatch }: { tr: { setMeta: (k: string, v: boolean) => unknown }; dispatch?: unknown }) => { this.storage.photos = photos; if (dispatch) tr.setMeta("photos", true); return true; } } as never;
  },
});
const PhotoImage = Image.extend({
  renderHTML({ HTMLAttributes }) {
    const src = String(HTMLAttributes.src ?? "");
    const photos = (this.editor?.storage as unknown as { photoMap?: { photos: Record<string, EPhoto> } } | undefined)?.photoMap?.photos ?? {};
    return ["img", { ...HTMLAttributes, src: photoUrl(photos, src), "data-src": src, alt: HTMLAttributes.alt ?? "" }];
  },
}).configure({ inline: false });

/* 문단 정렬. 마크다운에는 정렬 문법이 없어서, 정렬한 문단·제목만 한 줄 HTML(<p align="center">…</p>)로 저장한다.
   GitHub·Obsidian도 이 형식을 정렬해서 보여 준다. 서버는 이 HTML을 정화(rehype-sanitize)한 뒤 받아들인다. */
type Align = "left" | "center" | "right";
const ALIGNS: Align[] = ["left", "center", "right"];
type JNode = { type?: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string; attrs?: Record<string, unknown> }[]; content?: JNode[] };
const escH = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** 정렬한 문단 안의 글자를 HTML로(굵게·기울임·취소선·코드·링크·줄바꿈) */
function inlineHtml(nodes: JNode[] = []): string {
  return nodes.map((n) => {
    if (n.type === "hardBreak") return "<br>";
    if (n.type !== "text") return "";
    let out = escH(n.text ?? "");
    for (const m of n.marks ?? []) {
      if (m.type === "bold") out = `<strong>${out}</strong>`;
      else if (m.type === "italic") out = `<em>${out}</em>`;
      else if (m.type === "strike") out = `<s>${out}</s>`;
      else if (m.type === "code") out = `<code>${out}</code>`;
      else if (m.type === "link" && typeof m.attrs?.href === "string") out = `<a href="${escH(m.attrs.href)}">${out}</a>`;
    }
    return out;
  }).join("");
}
const alignOf = (n: JNode) => (ALIGNS.includes(n.attrs?.textAlign as Align) && n.attrs?.textAlign !== "left" ? (n.attrs!.textAlign as Align) : null);
const alignAttr = {
  textAlign: {
    default: null,
    parseHTML: (el: HTMLElement) => { const v = el.getAttribute("align") || el.style.textAlign; return ALIGNS.includes(v as Align) && v !== "left" ? v : null; },
    renderHTML: (a: { textAlign?: string | null }) => (a.textAlign ? { align: a.textAlign } : {}),
  },
};
const AlignParagraph = Paragraph.extend({
  addAttributes() { return { ...this.parent?.(), ...alignAttr }; },
  renderMarkdown: ((node: JNode, h: never, ctx: never) => {
    const al = alignOf(node);
    if (al && node.content?.length) return `<p align="${al}">${inlineHtml(node.content)}</p>`;
    return (Paragraph.config.renderMarkdown as (n: JNode, h: never, c: never) => string)(node, h, ctx);
  }) as never,
});
const AlignHeading = Heading.extend({
  addAttributes() { return { ...this.parent?.(), ...alignAttr }; },
  renderMarkdown: ((node: JNode, h: never, ctx: never) => {
    const al = alignOf(node), lv = Number(node.attrs?.level) || 2;
    if (al && node.content?.length) return `<h${lv} align="${al}">${inlineHtml(node.content)}</h${lv}>`;
    return (Heading.config.renderMarkdown as (n: JNode, h: never, c: never) => string)(node, h, ctx);
  }) as never,
}).configure({ levels: [2, 3, 4] });

export function RichEditor({ value, onChange, photos, handle, labelledBy, onPhoto }: { value: string; onChange: (md: string) => void; photos: Record<string, EPhoto>; handle: React.RefObject<RichHandle | null>; labelledBy: string; onPhoto?: () => void }) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ paragraph: false, heading: false, link: { openOnClick: false, autolink: true } }),
      AlignParagraph, AlignHeading,
      PhotoMap, PhotoImage,
      Table.configure({ resizable: false }), TableRow, TableHeader, TableCell,
      TaskList, TaskItem.configure({ nested: true }),
      Markdown,
    ],
    content: value,
    contentType: "markdown",
    editorProps: { attributes: { class: "prose rich-body", "aria-labelledby": labelledBy, role: "textbox", "aria-multiline": "true" } },
  });

  useEffect(() => {
    if (!editor) return;
    // 맨 끝의 빈 줄(사진 뒤에 커서를 두려고 만든 것)은 마크다운에 &nbsp;로 남지 않게 뗀다
    const up = () => onChange(editor.getMarkdown().replace(/(\s*&nbsp;)+\s*$/, "\n"));
    editor.on("update", up);
    return () => { editor.off("update", up); };
  }, [editor, onChange]);

  // 사진처럼 한 덩어리인 블록을 맨 끝에 넣으면 넣은 블록 자체가 선택된다. 그대로 두면 다음에 넣는 사진이 앞 사진을 덮어쓴다
  // (여러 장을 올리면 몇 장만 남던 문제, 11/24). 선택된 블록은 건너뛰고 그 뒤에 넣고, 넣은 뒤 블록이 선택돼 있으면 빈 줄을 만들어 커서를 옮긴다.
  useImperativeHandle(handle, () => ({ insertMarkdown: (md: string) => {
    if (!editor) return;
    const sel = editor.state.selection;
    const at = sel instanceof NodeSelection ? sel.to : sel.from === sel.to ? sel.from : null;
    const c = editor.chain().focus();
    (at === null ? c.insertContent(md, { contentType: "markdown" }) : c.insertContentAt(at, md, { contentType: "markdown" })).run();
    if (editor.state.selection instanceof NodeSelection) editor.chain().insertContentAt(editor.state.selection.to, { type: "paragraph" }).focus().run();
    window.setTimeout(() => fixImages(editor, photos), 50);
  } }), [editor, photos]);

  // 사진 목록이 바뀌면(올리기 끝, 지우기) 주소 표를 갈아 끼우고 다시 그린다
  useEffect(() => {
    if (!editor) return;
    (editor.commands as unknown as { setPhotoMap: (p: Record<string, EPhoto>) => boolean }).setPhotoMap(photos);
    fixImages(editor, photos);
  }, [photos, editor]);

  return (
    <div className="rich">
      {editor && <Toolbar editor={editor} />}
      <div className="rich-stage">
        <EditorContent editor={editor} />
        {editor && <PlusMenu editor={editor} onPhoto={onPhoto} />}
      </div>
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const t = useT("admin");
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"), italic: e.isActive("italic"), strike: e.isActive("strike"), code: e.isActive("code"),
      h2: e.isActive("heading", { level: 2 }), h3: e.isActive("heading", { level: 3 }),
      ul: e.isActive("bulletList"), ol: e.isActive("orderedList"), task: e.isActive("taskList"), quote: e.isActive("blockquote"), pre: e.isActive("codeBlock"),
      link: e.isActive("link"), table: e.isActive("table"),
      al: (["center", "right"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
      undo: e.can().undo(), redo: e.can().redo(),
    }),
  });
  const c = () => editor.chain().focus();
  // 커서가 있는 문단·제목(여러 개를 골랐으면 모두)에 정렬을 준다
  const setAlign = (a: Align | null) => c().updateAttributes("paragraph", { textAlign: a }).updateAttributes("heading", { textAlign: a }).run();
  const link = () => {
    if (s.link) { c().unsetLink().run(); return; }
    const url = window.prompt(t("richEditor.linkAddress"), "https://");
    if (url && /^(https?:\/\/|\/|mailto:)/.test(url)) c().extendMarkRange("link").setLink({ href: url }).run();
  };
  return (
    <div className="rich-bar" role="toolbar" aria-label={t("richEditor.formatting")}>
      <B label="B" title={t("richEditor.bold")} on={s.bold} run={() => c().toggleBold().run()} />
      <B label="I" title={t("richEditor.italic")} on={s.italic} run={() => c().toggleItalic().run()} />
      <B label="S" title={t("richEditor.strikethrough")} on={s.strike} run={() => c().toggleStrike().run()} />
      <B label="</>" title={t("richEditor.inlineCode")} on={s.code} run={() => c().toggleCode().run()} />
      <span className="sep" />
      <B label={t("admin.title")} title={t("richEditor.largeHeading")} on={s.h2} run={() => c().toggleHeading({ level: 2 }).run()} />
      <B label={t("richEditor.subheading")} title={t("richEditor.smallHeading")} on={s.h3} run={() => c().toggleHeading({ level: 3 }).run()} />
      <span className="sep" />
      <B label={t("richEditor.list")} title={t("richEditor.bulletedList")} on={s.ul} run={() => c().toggleBulletList().run()} />
      <B label={t("richEditor.n1List")} title={t("richEditor.numberedList")} on={s.ol} run={() => c().toggleOrderedList().run()} />
      <B label={t("richEditor.toDo")} title={t("richEditor.toDoList")} on={s.task} run={() => c().toggleTaskList().run()} />
      <B label={t("richEditor.quote")} title={t("richEditor.quote")} on={s.quote} run={() => c().toggleBlockquote().run()} />
      <B label={t("richEditor.code")} title={t("richEditor.codeBlock")} on={s.pre} run={() => c().toggleCodeBlock().run()} />
      <span className="sep" />
      <B label="⇤" title={t("richEditor.alignLeft")} on={s.al === "left"} run={() => setAlign(null)} />
      <B label="↔" title={t("richEditor.alignCenter")} on={s.al === "center"} run={() => setAlign("center")} />
      <B label="⇥" title={t("richEditor.alignRight")} on={s.al === "right"} run={() => setAlign("right")} />
      <span className="sep" />
      <B label={t("richEditor.link")} title={s.link ? t("richEditor.removeLink") : t("richEditor.addLink")} on={s.link} run={link} />
      <B label={t("richEditor.table")} title={s.table ? t("richEditor.deleteTable") : t("richEditor.insertTable33")} on={s.table} run={() => (s.table ? c().deleteTable().run() : c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())} />
      {s.table && <>
        <B label={t("richEditor.row")} title={t("richEditor.addRowBelow")} run={() => c().addRowAfter().run()} />
        <B label={t("richEditor.col")} title={t("richEditor.addColumnRight")} run={() => c().addColumnAfter().run()} />
        <B label={t("richEditor.row2")} title={t("richEditor.deleteRow")} run={() => c().deleteRow().run()} />
        <B label={t("richEditor.col2")} title={t("richEditor.deleteColumn")} run={() => c().deleteColumn().run()} />
      </>}
      <span className="sep" />
      <B label={t("backupAdmin.restore")} title={t("backupAdmin.restore")} disabled={!s.undo} run={() => c().undo().run()} />
      <B label={t("richEditor.redo")} title={t("richEditor.redo2")} disabled={!s.redo} run={() => c().redo().run()} />
    </div>
  );
}

function B({ on, label, title, run, disabled }: { on?: boolean; label: string; title: string; run: () => void; disabled?: boolean }) {
  return <button type="button" aria-pressed={on} title={title} aria-label={title} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={run}>{label}</button>;
}

/* 글 안 + 메뉴(Medium처럼): 커서가 빈 줄에 있으면 왼쪽에 +가 나타나고, 누르면 넣을 것을 고른다.
   유튜브 영상은 주소 한 줄로 넣고, 발행하면 본문에서 영상으로 보인다(lib/markdown.ts). */
const YT_RE = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com\/(watch\?v=|shorts\/|live\/)|youtu\.be\/)[\w-]{6,}/i;
function PlusMenu({ editor, onPhoto }: { editor: Editor; onPhoto?: () => void }) {
  const t = useT("admin");
  const [pos, setPos] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [yt, setYt] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const check = () => {
      const { selection } = editor.state;
      const $f = selection.$from;
      const empty = selection.empty && $f.parent.type.name === "paragraph" && $f.parent.content.size === 0 && $f.depth === 1;
      if (!empty) { setPos(null); setOpen(false); setYt(null); return; }
      const stage = box.current?.parentElement;
      if (!stage) return;
      const c = editor.view.coordsAtPos(selection.from), b = stage.getBoundingClientRect();
      setPos(c.top - b.top + (c.bottom - c.top) / 2);
    };
    editor.on("selectionUpdate", check); editor.on("update", check); editor.on("focus", check);
    return () => { editor.off("selectionUpdate", check); editor.off("update", check); editor.off("focus", check); };
  }, [editor]);
  if (pos === null) return <div ref={box} hidden />;
  const c = () => editor.chain().focus();
  const items: { label: string; hint: string; run: () => void }[] = [
    ...(onPhoto ? [{ label: t("apiAdminWork.photo"), hint: t("richEditor.insertedAtTheCursor"), run: () => { setOpen(false); onPhoto(); } }] : []),
    { label: t("richEditor.youtubeVideo"), hint: t("richEditor.pasteAnAddressTo"), run: () => setYt("") },
    { label: t("richEditor.codeBlock"), hint: "```", run: () => { c().toggleCodeBlock().run(); setOpen(false); } },
    { label: t("richEditor.quote"), hint: ">", run: () => { c().toggleBlockquote().run(); setOpen(false); } },
    { label: t("richEditor.subheading"), hint: "##", run: () => { c().toggleHeading({ level: 2 }).run(); setOpen(false); } },
    { label: t("richEditor.table"), hint: "3×3", run: () => { c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); setOpen(false); } },
    { label: t("richEditor.divider"), hint: "---", run: () => { c().setHorizontalRule().run(); setOpen(false); } },
  ];
  const addYt = () => {
    const u = (yt ?? "").trim();
    if (!YT_RE.test(u)) return;
    const url = /^https?:/.test(u) ? u : `https://${u}`;
    c().insertContent({ type: "paragraph", content: [{ type: "text", text: url }] }).run();
    setYt(null); setOpen(false);
  };
  return (
    <div ref={box} className="rich-plus" style={{ top: pos }}>
      <button type="button" className="rich-plus-btn" aria-label={t("richEditor.insertMenu")} aria-expanded={open} title={t("richEditor.insertPhotoVideoCode")} onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(!open); setYt(null); }}><span aria-hidden="true">+</span></button>
      {open && (
        <div className="rich-plus-menu" role="menu" aria-label={t("richEditor.whatToInsert")} onMouseDown={(e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); }}>
          {yt === null ? items.map((it) => (
            <button key={it.label} type="button" role="menuitem" onClick={it.run}><b>{it.label}</b><span>{it.hint}</span></button>
          )) : (
            <div className="rich-plus-yt">
              <input type="url" autoFocus value={yt} placeholder="https://youtu.be/…" aria-label={t("richEditor.youtubeAddress")} onChange={(e) => setYt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addYt(); } if (e.key === "Escape") { setYt(null); editor.commands.focus(); } }} />
              <button type="button" className="btn solid" disabled={!YT_RE.test((yt ?? "").trim())} onClick={addYt}>{t("richEditor.insert")}</button>
              <small className="hint">{t("richEditor.itShowsAsAn")}</small>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
