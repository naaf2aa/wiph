import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeShikiFromHighlighter from "@shikijs/rehype/core";
import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import rehypeStringify from "rehype-stringify";
import { randomBytes } from "node:crypto";
import type { Photo } from "./types.ts";
import { getT } from "@/i18n/server";

// 코드 색칠: 처음 켤 때 모든 언어를 불러오면 Lambda 콜드 스타트가 15초를 넘겼다(11/19). 쓰는 언어만, 정규식 엔진은 WASM 없이.
let highlighter: Promise<HighlighterCore> | null = null;
const getHighlighter = () => (highlighter ??= createHighlighterCore({
  themes: [import("@shikijs/themes/github-light"), import("@shikijs/themes/github-dark-dimmed")],
  langs: [import("@shikijs/langs/c"), import("@shikijs/langs/cpp"), import("@shikijs/langs/javascript"), import("@shikijs/langs/typescript"), import("@shikijs/langs/python"), import("@shikijs/langs/bash"), import("@shikijs/langs/json")],
  engine: createJavaScriptRegexEngine(),
}));
// 글에 쓰는 이름 → 불러온 언어
const ALIAS: Record<string, string> = { arduino: "cpp", ino: "cpp", js: "javascript", ts: "typescript", py: "python", sh: "bash", shell: "bash" };

const LANGS: Record<string, string> = { arduino: "Arduino (C++)", cpp: "C++", c: "C", js: "JavaScript", ts: "TypeScript", py: "Python", sh: "Terminal", bash: "Terminal", json: "JSON" };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** 사진 주소 자리표시. 미리 만든 HTML에는 이 표시로 저장하고, 보여 줄 때 실제 주소로 바꾼다(예시 사진 주소가 빌드마다 바뀌기 때문). */
export const photoToken = (key: string) => `@@PHOTO:${key}@@`;
export const fillPhotoTokens = (html: string, src: (key: string) => string) => html.replace(/@@PHOTO:(media\/[a-f0-9]{16}|sample\/[a-z0-9.-]+)@@/g, (_, k: string) => src(k));

/** 본문 마크다운 → HTML. ![](photo:<id>)는 사진 설명·EXIF가 붙은 figure로, 코드 블록은 언어 이름과 문법 강조를 붙인다.
 *  글을 저장할 때(관리 화면, scripts/seed.ts) 한 번 만들어 DB의 html에 넣는다. 읽을 때 만들면 Lambda 콜드 스타트가 5초 넘게 걸렸다(11/19). */
export async function renderMarkdown(src: string, photos: Record<string, Photo> = {}): Promise<string> {
  const tt = await getT("public");
  // 사진 줄을 먼저 자리표시로 바꿔 두고, 변환이 끝난 뒤 figure로 바꾼다(정화 단계에서 지워지지 않게).
  const figures: string[] = [];
  const slot = `PHOTOSLOT${randomBytes(6).toString("hex")}x`; // 글쓴이가 같은 글자를 써 넣어도 사진 자리로 바뀌지 않게
  const pre = src.replace(/^!\[\]\(photo:(\w+)\)\s*$/gm, (_, id: string) => {
    const p = photos[id];
    if (!p) return "";
    const cap = p.cap ?? "";
    const exif = p.showExif && p.exif ? p.exif : "";
    figures.push(`<figure><button type="button" class="zoom" data-full="@@FULL:${p.key}@@" data-cap="${esc(cap)}" data-exif="${esc(exif)}" aria-label="${esc(tt("md.zoom", { cap: cap || tt("postList.photos") }))}"><img src="${photoToken(p.key)}" srcset="@@SRCSET:${p.key}@@" sizes="(max-width: 760px) 100vw, 880px" width="${p.w}" height="${p.h}" alt="${esc(cap)}" loading="lazy" decoding="async"></button>${cap || exif ? `<figcaption><span>${esc(cap)}</span>${exif ? `<span class="num">${esc(exif)}</span>` : ""}</figcaption>` : ""}</figure>`);
    return `\n\n${slot}${figures.length - 1}\n\n`;
  });
  // 유튜브 주소만 있는 줄 → 영상(글 안 + 메뉴로 넣은 것). 주소 그대로, <주소>, [주소](주소) 모두 받는다
  const pre1 = pre.replace(/^(?:<|\[[^\]\n]*\]\()?(https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{6,20})[^\s)>]*)[>)]?\s*$/gm, (_, url: string, id: string) => {
    const t = /[?&]t=(\d+)/.exec(url)?.[1];
    figures.push(`<figure class="embed yt-embed"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}${t ? `?start=${t}` : ""}" title="${esc(tt("md.youtube"))}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></figure>`);
    return `\n\n${slot}${figures.length - 1}\n\n`;
  });
  const codeLangs: string[] = [];
  const pre2 = pre1.replace(/^```(\w+)?\s*$/gm, (m, lang: string | undefined) => {
    if (!lang) return m;
    codeLangs.push(lang);
    return "```" + (ALIAS[lang] ?? lang);
  });

  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    // 본문 속 HTML(정렬한 문단 <p align="center"> 등)을 살린 뒤 바로 정화한다. 정화가 반드시 rehype-raw 다음에 와야 한다.
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSanitize, { ...defaultSchema, attributes: { ...defaultSchema.attributes, code: [["className", /^language-./]] } })
    .use(rehypeShikiFromHighlighter, (await getHighlighter()) as unknown as Parameters<typeof rehypeShikiFromHighlighter>[0], { themes: { light: "github-light", dark: "github-dark-dimmed" }, defaultColor: false, fallbackLanguage: "text" })
    .use(rehypeStringify)
    .process(pre2);

  let html = String(file);
  html = html.replace(new RegExp(`<p>${slot}(\\d+)</p>`, "g"), (_, i: string) => figures[Number(i)] ?? "");
  // 코드 블록에 언어 이름과 복사 버튼을 단다.
  let ci = 0;
  html = html.replace(/<pre class="shiki/g, (m) => {
    const lang = codeLangs[ci++];
    const label = lang ? (lang === "sh" || lang === "bash" ? tt("md.terminal") : LANGS[lang] ?? lang) : tt("markdown.code");
    return `<div class="code"><div class="code-head"><span>${esc(label)}</span><button type="button" data-copycode>${esc(tt("md.copy"))}</button></div>${m}`;
  });
  html = html.replace(/<\/pre>/g, (m) => (ci > 0 ? `${m}</div>` : m));
  return html;
}
