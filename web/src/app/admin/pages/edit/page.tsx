import { notFound } from "next/navigation";
import { Editor } from "@/components/admin/Editor";
import { getPages } from "@/lib/db";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminPagesEdit.editPage") };
}

export default async function AdminPageEdit({ searchParams }: PageProps<"/admin/pages/edit">) {
  const t = await getT("admin");
  const sp = await searchParams;
  const id = typeof sp.id === "string" ? sp.id : "";
  const pages = await getPages();
  const page = id ? pages.find((p) => p.id === id) : null;
  if (id && !page) notFound();
  const tops = pages.filter((p) => !p.parent).map((p) => ({ value: p.id, label: p.title }));
  return (
    <>
      <h1>{page ? t("adminPagesEdit.editPage2") : t("adminPagesEdit.newPage")}</h1>
      <p className="lead">{t("adminPagesEdit.topLevelPagesAttach")}</p>
      <Editor
        key={id || "new"}
        categories={[]}
        topPages={tops}
        init={page ? { mode: "page", isNew: false, slug: page.id, title: page.title, body: page.body, parent: page.parent, defaultWhen: page.updatedAt } : { mode: "page", isNew: true, slug: "", title: "", body: "", defaultWhen: "2026-01-01T00:00:00Z" }}
      />
    </>
  );
}
