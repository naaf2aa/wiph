import { redirect } from "next/navigation";
import { HomeAdmin } from "@/components/admin/HomeAdmin";
import { currentUser } from "@/lib/auth/session";
import { getBoards } from "@/lib/boards";
import { getCategories, isArchived } from "@/lib/db";
import { BLOCK_NAME, BLOCK_TYPES, getHome } from "@/lib/home";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "첫 화면" };

export default async function AdminHome() {
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const [home, boards, cats, settings] = await Promise.all([getHome(), getBoards(), getCategories(), getSettings()]);
  return (
    <>
      <h1>첫 화면</h1>
      <p className="lead">첫 화면을 블로그 최신 글 목록으로 둘지, 게시판·블로그·공지 같은 블록을 골라 배치할지 정해요. 블록은 폭(전체·절반)과 순서를 바꿀 수 있고, 휴대폰에서는 한 줄로 쌓여요. 블록 배치로 바꾸면 메뉴의 &ldquo;최신 글&rdquo;은 /latest로 가요.</p>
      <HomeAdmin
        init={home}
        types={BLOCK_TYPES.map((t) => ({ value: t, label: BLOCK_NAME[t] }))}
        boards={boards.map((b) => ({ value: b.id, label: b.name }))}
        cats={[{ value: "", label: "전체" }, ...cats.filter((c) => !isArchived(cats, c.id)).map((c) => ({ value: c.id, label: `${c.parent ? `${cats.find((x) => x.id === c.parent)?.name} / ` : ""}${c.name}` }))]}
        areas={[{ value: "", label: settings.boardsLabel || "게시판" }, ...(settings.boardGroups ?? []).map((g) => ({ value: g.id, label: g.label }))]}
        siteType={settings.siteType ?? "blog"}
      />
    </>
  );
}
