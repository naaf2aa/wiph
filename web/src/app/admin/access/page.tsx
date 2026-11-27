import { redirect } from "next/navigation";
import { AccessAdmin } from "@/components/admin/AccessAdmin";
import { boardRules, catRules } from "@/lib/access";
import { currentUser } from "@/lib/auth/session";
import { getBoards } from "@/lib/boards";
import { getCategories, isArchived } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "권한" };

export default async function AdminAccess() {
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const [cats, boards, settings] = await Promise.all([getCategories(), getBoards(), getSettings()]);
  const tops = cats.filter((c) => !c.parent);
  const order = tops.flatMap((t) => [t, ...cats.filter((c) => c.parent === t.id)]);
  return (
    <>
      <h1>권한</h1>
      <p className="lead">곳마다 누가 읽고, 글을 쓰고, 댓글을 달고, AI로 쓸 수 있는지 등급으로 정해요. 회원 한 명만 따로 허락하려면 그 회원의 등급을 바꿔 주세요(관리 &gt; 회원). <b>읽기를 막으면</b> 그 글은 검색엔진·사이트맵·RSS·새 글 알림에서 빠지고, 권한이 없는 사람에게는 제목만 보여요. 다만 글에 넣은 사진·첨부 파일의 주소를 아는 사람은 열 수 있어요. AI 요금은 쓰는 사람의 키로 나가요.</p>
      <AccessAdmin
        cats={order.map((c) => {
          const r = catRules(c.id, cats, settings.blogAi);
          return { id: c.id, name: c.name, child: !!c.parent, archived: isArchived(cats, c.id), own: { read: c.read, comment: c.comment, aiComment: c.aiComment, bots: c.bots }, rules: r };
        })}
        boards={boards.map((b) => ({ id: b.id, name: b.name, rules: boardRules(b) }))}
      />
    </>
  );
}
