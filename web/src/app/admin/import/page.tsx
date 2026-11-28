import { ImportAdmin } from "@/components/admin/ImportAdmin";
import { getCategories, isArchived } from "@/lib/db";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminImport.import") };
}

export default async function AdminImport() {
  const t = await getT("admin");
  const cats = await getCategories();
  return (
    <>
      <h1>{t("adminImport.import")}</h1>
      <p className="lead">{rich(t("adminImport.importPostsFromAnother"), { b: <b>{t("adminImport.drafts")}</b>, b2: <b>{t("adminAi.writeWithAi")}</b> })}</p>
      <ImportAdmin categories={cats.filter((c) => !isArchived(cats, c.id)).map((c) => ({ id: c.id, name: c.parent ? `${cats.find((p) => p.id === c.parent)?.name ?? ""} / ${c.name}` : c.name }))} />
    </>
  );
}
