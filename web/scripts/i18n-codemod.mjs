#!/usr/bin/env node
/* 박힌 한국어를 t()로 옮기는 반자동 도구(개발용).
   1) node scripts/i18n-codemod.mjs extract <파일...>
      → 파일마다 한국어 문구 목록(번호|문구). {이름}은 끼울 값, <b>…</b> 같은 자리는 rich()로 끼울 요소
   2) 번역 파일(줄마다 "파일|번호|영어", 복수형은 "한 개||여러 개")을 만든다
   3) node scripts/i18n-codemod.mjs apply <번역 파일> [--dry]
      → 코드를 t("<ns>.<키>")로 바꾸고 ko·en 사전에 넣는다. 키는 영어 앞 낱말로 만든다
   묶음: 경로에 /admin/ 이 있으면 admin, lib/mail·notify-mail이면 mail, 나머지 public
   이름공간(ns): 파일 이름에서(Comments.tsx → comments, board/[id]/[no]/page.tsx → boardIdNo)
   t를 둘 곳: 브라우저 파일은 대문자 이름 함수(컴포넌트)·use 훅에 useT, 서버 파일은 async 함수에 await getT.
   둘 곳을 못 찾은 문구(모듈 상수, 동기 도우미 등)와 데이터 비교(===, case)는 건드리지 않고 "손으로"로 알린다. */
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, basename, dirname } from "node:path";
import ts from "typescript";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";

/* 뽑을 때의 파일 내용 지문. 적용할 때 다르면 번호가 어긋났을 수 있어 멈춘다 */
const STAMP_DIR = join(tmpdir(), "wiph-i18n-codemod");
const stampOf = (rel) => join(STAMP_DIR, rel.replace(/[^\w]/g, "_") + ".hash");
const hashOf = (t) => createHash("sha1").update(t).digest("hex");

const ROOT = new URL("..", import.meta.url).pathname;
const HANGUL = /[ㄱ-ㆎ가-힣]/;
const ENT = { ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", gt: ">", lt: "<", amp: "&", middot: "·", nbsp: " ", hellip: "…", quot: '"', apos: "'", times: "×", rarr: "→", larr: "←", mdash: "—", ndash: "–" };
const decode = (s) => s.replace(/&(\w+);/g, (m, n) => ENT[n] ?? m).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
const BLOCK = new Set(["div", "ul", "ol", "li", "section", "form", "table", "tbody", "thead", "tr", "td", "th", "details", "header", "footer", "nav", "article", "main", "label", "select", "textarea", "input", "button", "h1", "h2", "h3", "p"]);

function bundleOf(rel) {
  if (/\/admin\//.test(rel) || /components\/admin\//.test(rel)) return "admin";
  if (/lib\/(mail|notify-mail|digest)/.test(rel)) return "mail";
  return "public";
}
function nsOf(rel) {
  const p = rel.replace(/^src\//, "").replace(/\.(tsx?|mts)$/, "");
  const cc = (x) => x.replace(/[[\].]/g, "").replace(/[-_](\w)/g, (_, c) => c.toUpperCase());
  const up = (x) => x.replace(/^\w/, (c) => c.toUpperCase());
  let parts = p.split("/");
  if (parts[0] === "app") {
    parts = parts.slice(1).filter((x) => !["page", "route", "layout"].includes(x));
    if (parts[0] === "api") parts = ["api", ...parts.slice(1)];
    const ns = parts.map(cc).filter(Boolean).map((x, i) => (i ? up(x) : x.replace(/^\w/, (c) => c.toLowerCase()))).join("");
    return ns || "root";
  }
  const last = cc(parts.pop() ?? "x");
  return last.replace(/^\w/, (c) => c.toLowerCase());
}

/* export const metadata = { title: "한글" } → generateMetadata()(사전을 쓰려면 async 함수여야 한다) */
function preMeta(text) {
  return text.replace(/^export const metadata(: Metadata)? = (\{.*\});$/m, (m, ann, obj) => (HANGUL.test(obj) ? `export async function generateMetadata()${ann ? ": Promise<Metadata>" : ""} {\n  return ${obj};\n}` : m));
}
function parse(file) {
  const text = preMeta(readFileSync(file, "utf8"));
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  return { text, sf, client: /^\s*["']use client["']/.test(text) };
}

const isFn = (n) => ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isMethodDeclaration(n);
function fnName(n) {
  if (n.name && ts.isIdentifier(n.name)) return n.name.text;
  if (n.parent && ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name)) return n.parent.name.text;
  return "";
}
const isAsync = (n) => !!n.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword);
function host(node, client) {
  for (let p = node.parent; p; p = p.parent) {
    if (!isFn(p)) continue;
    const name = fnName(p);
    const exported = !!p.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    // 서버: async 함수, 또는 컴포넌트(대문자 이름·export default)는 async로 바꿔서 쓴다
    const ok = client ? /^[A-Z]/.test(name) || /^use[A-Z]/.test(name) : isAsync(p) && (!!name || ts.isFunctionDeclaration(p) || ts.isMethodDeclaration(p)) || /^[A-Z]/.test(name) || (exported && ts.isFunctionDeclaration(p) && !name);
    if (ok && p.body && ts.isBlock(p.body)) return p;
    if (ok && p.body && !ts.isBlock(p.body)) return p; // 식 몸통: 블록으로 바꿔 준다
  }
  return null;
}
function badContext(node) {
  const p = node.parent;
  if (!p) return "";
  if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return "비교";
  if (ts.isCaseClause(p)) return "case";
  if (ts.isPropertyAssignment(p) && p.name === node) return "키";
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return "import";
  for (let q = p; q; q = q.parent) {
    if (ts.isCallExpression(q) && /^console\./.test(q.expression.getText())) return "console";
    if (ts.isCallExpression(q) && /\.(includes|startsWith|endsWith|test|match|replace|split|indexOf)$/.test(q.expression.getText()) && q.arguments.some((a) => a === node || a.pos <= node.pos && node.end <= a.end)) return "데이터";
    if (isFn(q) || ts.isSourceFile(q)) break;
  }
  return "";
}

const hasJsx = (n) => { let f = false; const v = (x) => { if (ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x) || ts.isJsxFragment(x)) f = true; else ts.forEachChild(x, v); }; ts.forEachChild(n, v); return f; };
/* 문구 조각 모으기. 한 요소 안의 글자·식·작은 요소는 한 문구로 합친다 */
function collect(sf, text, client) {
  const items = []; const manual = [];
  const used = new Set();
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
  const varName = (e, taken) => {
    let b = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : ts.isCallExpression(e) && ts.isIdentifier(e.expression) ? e.expression.text : ts.isElementAccessExpression(e) && ts.isPropertyAccessExpression(e.expression) ? e.expression.name.text : "v";
    b = b.replace(/[^\w]/g, "") || "v";
    if (/^(length|size|count|total)$/.test(b)) b = "n"; // 수는 n(복수형이 n을 본다)
    let n = b, i = 2; while (taken.has(n)) n = `${b}${i++}`; taken.add(n); return n;
  };
  const push = (it, node) => {
    const why = badContext(node);
    if (why) { manual.push({ line: lineOf(node), why, s: it.ko.slice(0, 50) }); return; }
    const h = host(node, client);
    if (!h) { manual.push({ line: lineOf(node), why: "t 둘 곳 없음", s: it.ko.slice(0, 50) }); return; }
    it.host = h; items.push(it);
  };
  const visit = (node) => {
    // 요소 하나의 자식에 한글 글자가 있으면 합친다
    if ((ts.isJsxElement(node) || ts.isJsxFragment(node))) {
      const all0 = node.children.filter((c) => !(ts.isJsxText(c) && !c.text.trim()));
      // 한글 글자가 있는 첫 조각~마지막 조각 사이만 합친다(앞뒤의 아이콘 같은 요소는 그대로 둔다)
      const fi = all0.findIndex((c) => ts.isJsxText(c) && HANGUL.test(c.text));
      let li = -1; all0.forEach((c, i) => { if (ts.isJsxText(c) && HANGUL.test(c.text)) li = i; });
      // 바로 앞뒤에 붙은 값({이름})도 같이 묶는다
      let a = fi, z = li;
      while (a > 0 && ts.isJsxExpression(all0[a - 1]) && all0[a - 1].expression && !hasJsx(all0[a - 1])) a--;
      while (z >= 0 && z < all0.length - 1 && ts.isJsxExpression(all0[z + 1]) && all0[z + 1].expression && !hasJsx(all0[z + 1])) z++;
      const kids = fi < 0 ? all0 : all0.slice(a, z + 1);
      const hasText = kids.some((c) => ts.isJsxText(c) && HANGUL.test(c.text));
      const els = kids.filter((c) => ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c));
      const exprOk = kids.every((c) => !ts.isJsxExpression(c) || !c.expression || !hasJsx(c));
      const tagOf = (c) => (ts.isJsxElement(c) ? c.openingElement.tagName.getText() : c.tagName.getText());
      const blocky = els.some((c) => BLOCK.has(tagOf(c)));
      if (hasText && kids.length > 1 && els.length <= 4 && !blocky && exprOk && !kids.some((c) => ts.isJsxExpression(c) && c.expression && HANGUL.test(c.expression.getText()))) {
        const taken = new Set(); let ko = ""; const vars = []; const nodes = [];
        for (const c of kids) {
          if (ts.isJsxText(c)) ko += decode(c.text).replace(/\s*\n\s*/g, " ");
          else if (ts.isJsxExpression(c)) { if (!c.expression) continue; const n = varName(c.expression, taken); ko += `{${n}}`; vars.push([n, c.expression.getText()]); }
          else { let b = tagOf(c).replace(/\W/g, "").replace(/^\w/, (x) => x.toLowerCase()) || "el", n = b, i = 2; while (taken.has(n)) n = `${b}${i++}`; taken.add(n); ko += `{${n}}`; nodes.push([n, c]); }
        }
        const first = kids[0], last = kids[kids.length - 1];
        push({ kind: nodes.length ? "rich" : "group", ko: ko.trim(), vars, nodes, start: first.getStart(), end: last.getEnd(), line: lineOf(first) }, first);
        for (const [, c] of nodes) visit(c);
        // 묶음 바깥의 자식도 본다
        for (const c of node.children) if (c.getEnd() <= first.getStart() || c.getStart() >= last.getEnd()) visit(c);
        if (ts.isJsxElement(node)) ts.forEachChild(node.openingElement, visit);
        return;
      }
    }
    if (ts.isJsxText(node) && HANGUL.test(node.text)) {
      const raw = node.getText(); const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
      push({ kind: "jsxtext", ko: decode(raw.trim()).replace(/\s*\n\s*/g, " "), start: node.getStart() + lead.length, end: node.getEnd() - trail.length, line: lineOf(node) }, node);
    } else if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && HANGUL.test(node.text)) {
      const inAttr = node.parent && ts.isJsxAttribute(node.parent);
      push({ kind: inAttr ? "attr" : "str", ko: node.text, start: node.getStart(), end: node.getEnd(), line: lineOf(node) }, node);
    } else if (ts.isTemplateExpression(node) && HANGUL.test(node.getText())) {
      const taken = new Set(); let ko = node.head.text; const vars = [];
      let bad = false;
      for (const sp of node.templateSpans) { if (HANGUL.test(sp.expression.getText())) bad = true; const n = varName(sp.expression, taken); ko += `{${n}}` + sp.literal.text; vars.push([n, sp.expression.getText()]); }
      if (bad) { ts.forEachChild(node, visit); manual.push({ line: lineOf(node), why: "템플릿 안 한글 식", s: node.getText().slice(0, 50) }); return; }
      push({ kind: "tpl", ko, vars, start: node.getStart(), end: node.getEnd(), line: lineOf(node) }, node);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { items, manual };
}

const okLines = (text) => new Set(text.split("\n").map((l, i) => (l.includes("i18n-ok") ? i + 1 : 0)).filter(Boolean));

function extract(files) {
  for (const f of files) {
    const rel = relative(ROOT, join(process.cwd(), f)).replace(/^web\//, "");
    const abs = join(ROOT, rel);
    const { text, sf, client } = parse(abs);
    const ok = okLines(text);
    const { items, manual } = collect(sf, text, client);
    mkdirSync(STAMP_DIR, { recursive: true }); writeFileSync(stampOf(rel), hashOf(readFileSync(abs, "utf8")));
    console.log(`## ${rel} (${client ? "client" : "server"}, ${bundleOf(rel)}.${nsOf(rel)})`);
    const verbose = process.env.V === "1";
    items.forEach((it, i) => { if (!ok.has(it.line)) console.log(`${i}|${it.ko}${verbose ? `   ⟵ ${it.line} ${it.kind} ${text.slice(it.start, it.end).replace(/\s+/g, " ").slice(0, 90)}` : ""}`); });
    for (const m of manual) if (!ok.has(m.line)) console.log(`  손으로 ${m.line}: [${m.why}] ${m.s}`);
  }
}

/* 영어 → 키(앞 낱말 3~4개를 camelCase) */
function keyFrom(en, taken) {
  const words = en.replace(/\{\w+\}/g, " ").replace(/['’]/g, "").replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean).slice(0, 4);
  let k = words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join("") || "text";
  if (/^\d/.test(k)) k = "n" + k;
  let n = k, i = 2; while (taken.has(n)) n = `${k}${i++}`; taken.add(n); return n;
}

/* "use client" 파일이 가져다 쓰는 파일인지(그러면 서버 전용 getT를 넣으면 안 된다) */
let clientImports = null;
function usedByClient(rel) {
  if (!clientImports) {
    clientImports = new Set();
    const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.(tsx?|mts)$/.test(n)) { const t = readFileSync(p, "utf8"); if (/^\s*["']use client["']/.test(t)) for (const m of t.matchAll(/^import (?!type )[^;]*?from\s+"([^"]+)"/gm)) { let spec = m[1]; if (spec.startsWith("@/")) spec = "src/" + spec.slice(2); else if (spec.startsWith(".")) spec = relative(ROOT, join(dirname(p), spec)); else continue; clientImports.add(spec.replace(/\.(tsx?|mts)$/, "")); } } } };
    walk(join(ROOT, "src"));
  }
  return clientImports.has(rel.replace(/\.(tsx?|mts)$/, "")) || clientImports.has(rel.replace(/\/index\.(tsx?|mts)$/, ""));
}

function apply(transFile, dry) {
  const lines = readFileSync(transFile, "utf8").split("\n").filter((l) => l.trim() && (!l.startsWith("#") || l.startsWith("## ")));
  const byFile = new Map();
  let cur = "";
  for (const l of lines) {
    if (l.startsWith("## ")) { cur = l.slice(3).trim().split(" ")[0]; continue; }
    let f, id, rest;
    if (/^\d+\|/.test(l)) { [id, ...rest] = l.split("|"); f = cur; } else [f, id, ...rest] = l.split("|");
    const en = rest.join("|").trim().replace(/\\n/g, "\n"); if (!byFile.has(f)) byFile.set(f, new Map()); byFile.get(f).set(Number(id), en);
  }
  const dicts = {};
  const dict = (lang, b) => { const k = `${lang}/${b}`; if (!dicts[k]) dicts[k] = JSON.parse(readFileSync(join(ROOT, `src/i18n/${lang}/${b}.json`), "utf8")); return dicts[k]; };
  for (const [rel, map] of byFile) {
    const abs = join(ROOT, rel);
    const st = existsSync(stampOf(rel)) ? readFileSync(stampOf(rel), "utf8") : "";
    if (st !== hashOf(readFileSync(abs, "utf8"))) { console.error(`  ✗ ${rel}: 뽑은 뒤 파일이 바뀌었어요(또는 뽑지 않았어요). 다시 extract 해 주세요. 건너뜀`); continue; }
    const { text, sf, client } = parse(abs);
    if (!client && usedByClient(rel)) { console.error(`  ✗ ${rel}: 브라우저 컴포넌트가 가져다 쓰는 파일이라 getT를 넣을 수 없어요. 손으로(t를 인자로) 옮겨 주세요. 건너뜀`); continue; }
    const { items } = collect(sf, text, client);
    const bundle = bundleOf(rel), ns = nsOf(rel);
    const ko = dict("ko", bundle), en = dict("en", bundle);
    ko[ns] ??= {}; en[ns] ??= {};
    const taken = new Set(Object.keys(ko[ns]));
    // 같은 문구가 이 묶음 어디에 있으면 그 키를 다시 쓴다(이 이름공간이 먼저)
    const koRev = new Map();
    const walkKo = (o, pre) => { for (const [k, v] of Object.entries(o)) { if (typeof v === "string") { if (!koRev.has(v)) koRev.set(v, pre + k); } else if (v && typeof v === "object" && !("other" in v)) walkKo(v, `${pre}${k}.`); } };
    walkKo(ko[ns], `${ns}.`); walkKo(ko, "");
    // t 이름: 파일에 t가 이미 있으면 tt
    let tName = "t";
    const hasT = (n) => { let found = false; const v = (x) => { if ((ts.isVariableDeclaration(x) || ts.isParameter(x)) && ts.isIdentifier(x.name) && x.name.text === n) found = true; ts.forEachChild(x, v); }; v(sf); return found; };
    if (hasT("t")) tName = hasT("tt") ? "t9" : "tt";
    const edits = []; const hosts = new Set(); let needRich = false;
    items.forEach((it, i) => {
      if (!map.has(i)) return;
      const enText = map.get(i);
      let full = koRev.get(it.ko);
      if (!full) { const key = keyFrom(enText.split("||")[0], taken); ko[ns][key] = it.ko; full = `${ns}.${key}`; koRev.set(it.ko, full); en[ns][key] = enText.includes("||") ? { one: enText.split("||")[0], other: enText.split("||")[1] } : enText; }
      const varsObj = it.vars?.length ? `, { ${it.vars.map(([n, e]) => (n === e ? n : `${n}: ${e}`)).join(", ")} }` : "";
      let rep;
      if (it.kind === "rich") {
        needRich = true;
        const nodeObj = it.nodes.map(([n, c]) => `${n}: ${c.getText()}`).join(", ");
        rep = `{rich(${tName}("${full}"${varsObj}), { ${nodeObj} })}`;
      } else if (it.kind === "group" || it.kind === "jsxtext") rep = `{${tName}("${full}"${varsObj})}`;
      else if (it.kind === "attr") rep = `{${tName}("${full}")}`;
      else rep = `${tName}("${full}"${varsObj})`;
      edits.push({ start: it.start, end: it.end, rep });
      hosts.add(it.host);
    });
    // 안쪽 rich 요소는 바깥 교체에 이미 들어 있으므로, 바깥과 겹치는 안쪽 교체는 바깥 텍스트 안에서 다시 만든다
    edits.sort((a, b) => a.start - b.start);
    const top = [];
    for (const e of edits) {
      const outer = top.find((o) => o.start <= e.start && e.end <= o.end);
      if (outer) (outer.inner ??= []).push(e); else top.push(e);
    }
    const render = (e) => {
      if (!e.inner?.length) return e.rep;
      // 바깥 rep 안의 안쪽 원문을 바꾼다
      let r = e.rep;
      for (const ie of e.inner) { const orig = text.slice(ie.start, ie.end); r = r.replace(orig, render(ie)); }
      return r;
    };
    let out = text;
    // 호스트에 t 선언 넣기(뒤에서부터)
    const hostEdits = [];
    for (const h of hosts) {
      const decl = client ? `const ${tName} = useT("${bundle}");` : `const ${tName} = await getT("${bundle}");`;
      if (!client && !isAsync(h)) {
        const at = ts.isArrowFunction(h) ? h.getStart() : h.getStart() + (h.modifiers?.length ? h.getText().indexOf("function") : 0);
        hostEdits.push({ start: ts.isArrowFunction(h) ? h.getStart() : at, end: ts.isArrowFunction(h) ? h.getStart() : at, rep: "async " });
      }
      if (ts.isBlock(h.body)) hostEdits.push({ start: h.body.getStart() + 1, end: h.body.getStart() + 1, rep: `\n  ${decl}` });
      else hostEdits.push({ start: h.body.getStart(), end: h.body.getEnd(), rep: `{\n  ${decl}\n  return ${text.slice(h.body.getStart(), h.body.getEnd())};\n}`, wrap: true });
    }
    const all = [...top.map((e) => ({ ...e, rep: render(e) })), ...hostEdits].sort((a, b) => b.start - a.start || b.end - a.end);
    // 식 몸통 감싸기는 안쪽 교체를 먼저 반영해야 해서 따로 처리
    for (const e of all.filter((x) => !x.wrap)) out = out.slice(0, e.start) + e.rep + out.slice(e.end);
    if (all.some((x) => x.wrap)) console.error(`  ! ${rel}: 식 몸통 컴포넌트가 있어요. t 선언을 손으로 넣어 주세요.`);
    // import
    const imp = [];
    if (client && !/from "@\/i18n\/client"/.test(out)) imp.push('import { useT } from "@/i18n/client";');
    else if (client && !/\buseT\b/.test(out.split("\n").filter((l) => l.startsWith("import")).join("\n"))) out = out.replace(/import \{([^}]*)\} from "@\/i18n\/client";/, (m, g) => `import { ${[...new Set([...g.split(",").map((x) => x.trim()).filter(Boolean), "useT"])].join(", ")} } from "@/i18n/client";`);
    if (!client && !/from "@\/i18n\/server"/.test(out)) imp.push('import { getT } from "@/i18n/server";');
    else if (!client && !/import \{[^}]*\bgetT\b[^}]*\} from "@\/i18n\/server"/.test(out)) out = out.replace(/import \{([^}]*)\} from "@\/i18n\/server";/, (m, g) => `import { ${[...new Set([...g.split(",").map((x) => x.trim()).filter(Boolean), "getT"])].join(", ")} } from "@/i18n/server";`);
    if (needRich && !/from "@\/i18n\/rich"/.test(out)) imp.push('import { rich } from "@/i18n/rich";');
    if (imp.length) { const L = out.split("\n"); let idx = -1; L.forEach((l, i) => { if (/^import /.test(l) || (idx < 0 && /^\s*["']use (client|server)["'];?\s*$/.test(l))) idx = i; }); L.splice(idx + 1, 0, ...imp); out = L.join("\n"); }
    if (dry) console.log(out); else { writeFileSync(abs, out); for (const [k, d] of Object.entries(dicts)) writeFileSync(join(ROOT, `src/i18n/${k}.json`), JSON.stringify(d, null, 2) + "\n"); }
    console.log(`적용 ${rel}: ${edits.length}개 → ${bundle}.${ns} (t 이름 ${tName})`);
  }
  if (!dry) for (const [k, d] of Object.entries(dicts)) writeFileSync(join(ROOT, `src/i18n/${k}.json`), JSON.stringify(d, null, 2) + "\n");
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "extract") extract(rest);
else if (cmd === "apply") apply(rest[0], rest.includes("--dry"));
else console.log("extract <파일...> | apply <번역 파일> [--dry]");
