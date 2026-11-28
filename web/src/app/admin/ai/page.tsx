import { Workspace } from "@/components/admin/Workspace";
import { getCategories, isArchived } from "@/lib/db";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminAi.writeWithAi") };
}

// 자료(사진·글·코드·메모)와 요청으로 AI가 초안을 쓰고, 고쳐서 발행한다. 내 API 키는 내 정보 > AI 연결에서.
export default async function AdminAi() {
  const cats = await getCategories();
  return <Workspace cats={cats.filter((c) => !isArchived(cats, c.id)).sort((a, b) => a.order - b.order).map((c) => ({ id: c.id, name: c.parent ? `${cats.find((p) => p.id === c.parent)?.name ?? ""} / ${c.name}` : c.name }))} />;
}
