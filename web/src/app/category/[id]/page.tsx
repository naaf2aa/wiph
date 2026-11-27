import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListPage } from "@/components/ListPage";
import { getCategories } from "@/lib/db";
import { RSS_TYPES } from "@/site";
import { getSite } from "@/lib/brand";

export async function generateMetadata({ params }: PageProps<"/category/[id]">): Promise<Metadata> {
  const { id } = await params;
  const c = (await getCategories()).find((x) => x.id === id);
  if (!c) return { title: "카테고리" };
  return { title: c.name, description: `${(await getSite()).name}의 「${c.name}」 글 모음`, alternates: { canonical: `/category/${c.id}`, types: RSS_TYPES } };
}

export default async function CategoryPage({ params }: PageProps<"/category/[id]">) {
  const { id } = await params;
  const cats = await getCategories();
  if (!cats.some((c) => c.id === id)) notFound();
  return <ListPage category={id} />;
}
