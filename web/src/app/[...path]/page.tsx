import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { renderPage } from "@/skins/template/Shell";
import { Icon } from "@/components/Icon";
import { getPages } from "@/lib/db";
import { fillMedia } from "@/lib/media";
import { getT } from "@/i18n/server";

// 관리 화면에서 만든 페이지: /<id>(최상단) 또는 /<상위 id>/<id>(2단계). 날짜·댓글·RSS가 없다.
async function find(path: string[]) {
  if (path.length < 1 || path.length > 2) return null;
  const pages = await getPages();
  const [a, b] = path;
  const top = pages.find((p) => p.id === a && !p.parent);
  if (!top) return null;
  if (!b) return { page: top, parent: null, kids: pages.filter((p) => p.parent === top.id) };
  const child = pages.find((p) => p.id === b && p.parent === top.id);
  return child ? { page: child, parent: top, kids: [] } : null;
}

export async function generateMetadata({ params }: PageProps<"/[...path]">): Promise<Metadata> {
  const t = await getT("public");
  const f = await find((await params).path);
  return { title: f?.page.title ?? t("notFound.pageNotFound") };
}

export default async function SitePage({ params }: PageProps<"/[...path]">) {
  const f = await find((await params).path);
  if (!f) notFound();
  const { page, parent, kids } = f;
  const html = fillMedia(page.html);
  const tpl = await renderPage("page", {
    page: { title: page.title, url: parent ? `/${parent.id}/${page.id}` : `/${page.id}`, parent: parent ? { title: parent.title, url: `/${parent.id}` } : null, children: kids.map((k) => ({ title: k.title, url: `/${page.id}/${k.id}` })) },
  }, { content: <div className="prose" dangerouslySetInnerHTML={{ __html: html }} /> });
  if (tpl) return <article className="page tskin-page-wrap">{tpl}</article>;
  return (
    <article className="page">
      <h1>{page.title}</h1>
      {parent ? (
        <div className="post-meta"><Link href={`/${parent.id}`}>{parent.title}</Link><span aria-hidden="true">/</span><span>{page.title}</span></div>
      ) : <div className="page-gap" aria-hidden="true" />}
      <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
      {kids.length > 0 && (
        <div className="children">
          {kids.map((k) => <Link key={k.id} href={`/${page.id}/${k.id}`}>{k.title}<Icon name="right" /></Link>)}
        </div>
      )}
    </article>
  );
}
