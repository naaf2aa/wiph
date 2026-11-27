import { kindOf } from "@/lib/board-kind";
import Link from "next/link";
import { BoardsAdmin } from "@/components/admin/BoardsAdmin";
import { currentUser } from "@/lib/auth/session";
import { getBoards } from "@/lib/boards";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "게시판" };

export default async function AdminBoards() {
  const [boards, me, settings] = await Promise.all([getBoards(), currentUser(), getSettings()]);
  return (
    <>
      <h1>게시판</h1>
      <p className="lead">게시판을 만들면 기본 영역에 붙고, 영역마다 메인 메뉴에 묶음이 하나씩 보여요. 글 번호는 게시판마다 1번부터 매기고, 지운 글의 번호는 다시 쓰지 않아요. 게시판 설정은 관리자만 바꿀 수 있어요. 누가 읽고 쓰는지는 <Link href="/admin/access">권한</Link>, 공지는 <Link href="/admin/notices">공지</Link>에서 정해요.</p>
      <BoardsAdmin
        isAdmin={me?.user.grade === "admin"}
        boards={boards.map((b) => ({ id: b.id, name: b.name, desc: b.desc, write: b.write, secret: b.secret, files: b.files, menu: b.menu, count: b.count ?? 0, last: b.last ?? 0, group: b.group ?? "", kind: kindOf(b) }))}
        groups={settings.boardGroups ?? []}
        groupLabel={settings.boardsLabel ?? ""}
      />
    </>
  );
}
