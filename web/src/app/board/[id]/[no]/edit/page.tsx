import { Icon } from "@/components/Icon";
import Link from "next/link";
import { allows, boardRules } from "@/lib/access";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BoardForm } from "@/components/board/BoardForm";
import { currentUser } from "@/lib/auth/session";
import { OTP_REQUIRED } from "@/lib/auth/users";
import { bstatus, getBoard, getBoardPost } from "@/lib/boards";
import { formTimes } from "@/lib/board-form";

export const metadata: Metadata = { title: "글 고치기", robots: { index: false } };

export default async function BoardEdit({ params }: PageProps<"/board/[id]/[no]/edit">) {
  const { id, no } = await params;
  const board = await getBoard(id);
  const p = board && /^\d+$/.test(no) ? await getBoardPost(board.id, Number(no)) : null;
  if (!board || !p) notFound();
  const me = await currentUser().catch(() => null);
  if (!me) redirect(`/login?next=${encodeURIComponent(`/board/${id}/${no}/edit`)}`);
  const staff = OTP_REQUIRED(me.user.grade) && me.session.otpVerified;
  if (me.user.sub !== p.sub && !staff) redirect(`/board/${id}/${no}`);
  if (bstatus(p) === "gone") redirect(`/board/${id}/${no}`);
  return (
    <div className="admin bwrite">
      <header className="bpost-head">
        <Link className="bpost-board" href={`/board/${board.id}/${p.no}`}><Icon name="left" />{board.name} {p.no}번</Link>
        <h1>글 고치기</h1>
      </header>
      <BoardForm init={{ board: board.id, boardName: board.name, no: p.no, title: p.title, body: p.body, secret: !!p.secret, ai: p.ai, allowSecret: board.secret, allowFiles: board.files, needPhoto: !!board.needPhoto, allowAi: allows(me.user.grade, boardRules(board).aiPost), timed: !!(p.publishAt || p.expireAt), photos: p.photos, files: p.files, ...formTimes() }} />
    </div>
  );
}
