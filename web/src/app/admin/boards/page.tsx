import { kindOf } from "@/lib/board-kind";
import Link from "next/link";
import { BoardsAdmin } from "@/components/admin/BoardsAdmin";
import { currentUser } from "@/lib/auth/session";
import { getBoards } from "@/lib/boards";
import { getSettings } from "@/lib/settings";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminBoards.boards") };
}

export default async function AdminBoards() {
  const t = await getT("admin");
  const [boards, me, settings] = await Promise.all([getBoards(), currentUser(), getSettings()]);
  return (
    <>
      <h1>{t("adminBoards.boards")}</h1>
      <p className="lead">{rich(t("adminBoards.newBoardsJoinThe"), { link: <Link href="/admin/access">{t("adminAccess.permissions")}</Link>, link2: <Link href="/admin/notices">{t("adminBoards.notices")}</Link> })}</p>
      <BoardsAdmin
        isAdmin={me?.user.grade === "admin"}
        boards={boards.map((b) => ({ id: b.id, name: b.name, desc: b.desc, write: b.write, secret: b.secret, files: b.files, menu: b.menu, count: b.count ?? 0, last: b.last ?? 0, group: b.group ?? "", kind: kindOf(b) }))}
        groups={settings.boardGroups ?? []}
        groupLabel={settings.boardsLabel ?? ""}
      />
    </>
  );
}
