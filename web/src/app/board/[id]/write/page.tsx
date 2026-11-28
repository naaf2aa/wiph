import { Icon } from "@/components/Icon";
import Link from "next/link";
import { allows, boardRules } from "@/lib/access";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BoardForm } from "@/components/board/BoardForm";
import { currentUser } from "@/lib/auth/session";

import { canWrite, getBoard } from "@/lib/boards";
import { formTimes } from "@/lib/board-form";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("public");
  return { title: t("boardIdNo.write"), robots: { index: false } };
}

export default async function BoardWrite({ params }: PageProps<"/board/[id]/write">) {
  const t = await getT("public");
  const tp = await getT("public");
  const z = await getZone();
  const { id } = await params;
  const board = await getBoard(id);
  if (!board) notFound();
  const me = await currentUser().catch(() => null);
  if (!me) redirect(`/login?next=${encodeURIComponent(`/board/${id}/write`)}`);
  const w = canWrite(me.user, board);
  const msg = w.ok ? undefined : w.why === "grade" ? t("boardIdWrite.cantPostOnThis", { tp: tp(`grade.${me.user.grade}`), tp2: tp(`grade.${board.write}`) }) : w.why === "blocked" ? t("boardIdWrite.blocked") : t("boardIdWrite.otp");
  return (
    <div className="admin bwrite">
      <header className="bpost-head">
        <Link className="bpost-board" href={`/board/${board.id}`}><Icon name="left" />{board.name}</Link>
        <h1>{t("boardIdNo.write")}</h1>
        <div className="bpost-meta">{tp(`grade.${board.write}`)} {t("boardIdWrite.andAboveCanPost")}{board.files ? t("boardIdWrite.locationDataIsRemoved") : ""}</div>
      </header>
      <BoardForm blockedMsg={msg} init={{ board: board.id, boardName: board.name, title: "", body: "", secret: false, allowSecret: board.secret, allowFiles: board.files, needPhoto: !!board.needPhoto, allowAi: allows(me.user.grade, boardRules(board).aiPost), timed: false, ...formTimes(z) }} />
    </div>
  );
}
