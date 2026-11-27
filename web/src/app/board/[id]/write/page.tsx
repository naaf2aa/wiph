import { Icon } from "@/components/Icon";
import Link from "next/link";
import { allows, boardRules } from "@/lib/access";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BoardForm } from "@/components/board/BoardForm";
import { currentUser } from "@/lib/auth/session";
import { GRADE_NAME } from "@/lib/auth/users";
import { canWrite, getBoard } from "@/lib/boards";
import { formTimes } from "@/lib/board-form";

export const metadata: Metadata = { title: "글쓰기", robots: { index: false } };
const WHY: Record<string, string> = { blocked: "이용이 정지된 동안에는 글을 쓸 수 없어요.", otp: "보안 설정(OTP) 기한이 지나 새 글을 쓸 수 없어요. 내 정보에서 OTP를 설정하면 바로 다시 쓸 수 있어요." };

export default async function BoardWrite({ params }: PageProps<"/board/[id]/write">) {
  const { id } = await params;
  const board = await getBoard(id);
  if (!board) notFound();
  const me = await currentUser().catch(() => null);
  if (!me) redirect(`/login?next=${encodeURIComponent(`/board/${id}/write`)}`);
  const w = canWrite(me.user, board);
  const msg = w.ok ? undefined : w.why === "grade" ? `${GRADE_NAME[me.user.grade]}는 이 게시판에 글을 쓸 수 없어요. ${GRADE_NAME[board.write]} 이상만 쓸 수 있어요.` : WHY[w.why!];
  return (
    <div className="admin bwrite">
      <header className="bpost-head">
        <Link className="bpost-board" href={`/board/${board.id}`}><Icon name="left" />{board.name}</Link>
        <h1>글쓰기</h1>
        <div className="bpost-meta">{GRADE_NAME[board.write]} 이상 쓸 수 있어요.{board.files ? " 사진을 올리면 위치 정보는 자동으로 지워져요." : ""}</div>
      </header>
      <BoardForm blockedMsg={msg} init={{ board: board.id, boardName: board.name, title: "", body: "", secret: false, allowSecret: board.secret, allowFiles: board.files, needPhoto: !!board.needPhoto, allowAi: allows(me.user.grade, boardRules(board).aiPost), timed: false, ...formTimes() }} />
    </div>
  );
}
