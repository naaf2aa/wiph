import { ImportAdmin } from "@/components/admin/ImportAdmin";
import { getCategories, isArchived } from "@/lib/db";

export const metadata = { title: "가져오기" };

export default async function AdminImport() {
  const cats = await getCategories();
  return (
    <>
      <h1>가져오기</h1>
      <p className="lead">다른 블로그의 글 주소나 Obsidian 노트를 가져와요. 가져온 글은 바로 공개되지 않고 <b>임시 글</b>로 들어가거나, <b>AI로 작성</b>의 자료 라이브러리에 들어가요. 사진도 함께 옮겨요.</p>
      <ImportAdmin categories={cats.filter((c) => !isArchived(cats, c.id)).map((c) => ({ id: c.id, name: c.parent ? `${cats.find((p) => p.id === c.parent)?.name ?? ""} / ${c.name}` : c.name }))} />
    </>
  );
}
