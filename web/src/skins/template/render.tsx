import "server-only";
import parse, { type DOMNode, Element, type HTMLReactParserOptions } from "html-react-parser";
import type { ReactNode } from "react";
import type { BlockName } from "@/lib/tskin";

/* 템플릿이 그린 HTML → React. 허용 목록으로 한 번 더 거른다(올릴 때 검사와 별개).
   <wip-slot name="…">은 코어 기능 덩어리(댓글, 반응 등)로 바꾼다. */
const BANNED = new Set(["script", "style", "iframe", "frame", "frameset", "object", "embed", "applet", "base", "meta", "link", "form", "template", "portal", "noscript", "title", "head", "html", "body"]);
const URL_ATTRS = ["href", "src", "action", "poster", "xlink:href", "formaction", "background", "cite", "data"];
const okUrl = (v: string, attr: string, tag: string) => {
  const s = v.trim().replace(/[\u0000- ]/g, "").toLowerCase();
  if (s.startsWith("javascript:") || s.startsWith("vbscript:")) return false;
  if (s.startsWith("data:")) return tag === "img" && attr === "src" && /^data:image\/(png|jpeg|webp|gif|avif);/.test(s);
  if (/^(https?:)?\/\//.test(s)) return tag === "a" && attr === "href"; // 바깥 주소는 링크만(그림·글꼴은 스킨 assets와 사이트 사진만)
  return true;
};

export function toReact(html: string, slots: Partial<Record<BlockName, ReactNode>>): ReactNode {
  const opts: HTMLReactParserOptions = {
    replace(node: DOMNode) {
      if (!(node instanceof Element)) return;
      const tag = node.name.toLowerCase();
      if (tag === "wip-slot") return <>{slots[node.attribs.name as BlockName] ?? null}</>;
      if (BANNED.has(tag)) return <></>;
      for (const k of Object.keys(node.attribs)) {
        const lk = k.toLowerCase(), v = node.attribs[k];
        if (lk.startsWith("on") || lk === "srcdoc" || lk === "formaction" || lk === "is") { delete node.attribs[k]; continue; }
        if (URL_ATTRS.includes(lk) && !okUrl(v, lk, tag)) { delete node.attribs[k]; continue; }
        if (lk === "srcset" && v.split(",").some((part) => !okUrl(part.trim().split(/\s+/)[0] ?? "", "src", tag === "source" ? "img" : tag))) { delete node.attribs[k]; continue; }
        if (lk === "style" && /expression|javascript:|url\s*\(\s*['"]?\s*(https?:|\/\/)/i.test(v)) { delete node.attribs[k]; continue; }
      }
      if (tag === "a" && node.attribs.target === "_blank") node.attribs.rel = "noopener noreferrer";
      return undefined;
    },
  };
  return parse(html, opts);
}
