import { notFound } from "next/navigation";
import { Editor } from "@/components/admin/Editor";
import { getPages } from "@/lib/db";

export const metadata = { title: "페이지 편집" };

export default async function AdminPageEdit({ searchParams }: PageProps<"/admin/pages/edit">) {
  const sp = await searchParams;
  const id = typeof sp.id === "string" ? sp.id : "";
  const pages = await getPages();
  const page = id ? pages.find((p) => p.id === id) : null;
  if (id && !page) notFound();
  const tops = pages.filter((p) => !p.parent).map((p) => ({ value: p.id, label: p.title }));
  return (
    <>
      <h1>{page ? "페이지 고치기" : "새 페이지"}</h1>
      <p className="lead">최상단 페이지는 메뉴에 바로 붙고, 하위 페이지는 그 아래에 붙어요.</p>
      <Editor
        key={id || "new"}
        categories={[]}
        topPages={tops}
        init={page ? { mode: "page", isNew: false, slug: page.id, title: page.title, body: page.body, parent: page.parent, defaultWhen: page.updatedAt } : { mode: "page", isNew: true, slug: "", title: "", body: "", defaultWhen: "2026-01-01T00:00:00Z" }}
      />
    </>
  );
}
