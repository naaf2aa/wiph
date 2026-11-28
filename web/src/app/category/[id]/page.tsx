import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListPage } from "@/components/ListPage";
import { getCategories } from "@/lib/db";
import { RSS_TYPES } from "@/site";
import { getSite } from "@/lib/brand";
import { getT } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/category/[id]">): Promise<Metadata> {
  const t = await getT("public");
  const { id } = await params;
  const c = (await getCategories()).find((x) => x.id === id);
  if (!c) return { title: t("listPage.categories") };
  return { title: c.name, description: t("categoryId.postsInOn", { name: (await getSite()).name, name2: c.name }), alternates: { canonical: `/category/${c.id}`, types: RSS_TYPES } };
}

export default async function CategoryPage({ params }: PageProps<"/category/[id]">) {
  const { id } = await params;
  const cats = await getCategories();
  if (!cats.some((c) => c.id === id)) notFound();
  return <ListPage category={id} />;
}
