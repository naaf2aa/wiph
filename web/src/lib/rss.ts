import "server-only";
import { SITE_URL } from "./aws";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
export type FeedItem = { title: string; url: string; date: string; summary: string; html?: string; image?: string };

/** RSS 2.0. 링크·이미지는 절대 주소로. 10분 캐시(CloudFront·리더) */
export function rss(title: string, path: string, desc: string, items: FeedItem[]): Response {
  const abs = (u: string) => (u.startsWith("http") ? u : `${SITE_URL}${u}`);
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
<title>${esc(title)}</title>
<link>${SITE_URL}${path.replace(/\/rss\.xml$/, "") || "/"}</link>
<atom:link href="${SITE_URL}${path}" rel="self" type="application/rss+xml"/>
<description>${esc(desc)}</description>
<language>ko</language>
${items.map((i) => `<item>
<title>${esc(i.title)}</title>
<link>${abs(i.url)}</link>
<guid isPermaLink="true">${abs(i.url)}</guid>
<pubDate>${new Date(i.date).toUTCString()}</pubDate>
<description>${esc(i.summary)}</description>${i.html ? `\n<content:encoded><![CDATA[${i.image ? `<p><img src="${abs(i.image)}" alt=""></p>` : ""}${i.html.replace(/]]>/g, "]]&gt;").replace(/(src|href)="\//g, `$1="${SITE_URL}/`)}]]></content:encoded>` : ""}
</item>`).join("\n")}
</channel>
</rss>`;
  return new Response(body, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=600, s-maxage=600" } });
}
