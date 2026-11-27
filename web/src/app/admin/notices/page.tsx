import { NoticesAdmin } from "@/components/admin/NoticesAdmin";
import { allNotices, getBoards } from "@/lib/boards";

export const metadata = { title: "공지" };

export default async function AdminNotices() {
  const [boards, notices] = await Promise.all([getBoards(), allNotices()]);
  const where = (scope: string) => scope === "all" ? "모든 게시판" : scope === "home" ? "최신 글 맨 위" : scope === "feed" ? "최신 글에 발행" : boards.find((b) => b.id === scope)?.name ?? scope;
  return (
    <>
      <h1>공지</h1>
      <p className="lead">공지마다 보일 곳을 골라요. <b>게시판 공지</b>는 게시판 목록 위에 고정되고(한 목록에 5개까지), <b>최신 글 맨 위</b>는 첫 화면 위에 내릴 때까지 늘 보여요(가장 최근 하나만). <b>최신 글에 발행</b>은 글처럼 최신 글 목록에 한 번 올라가고, 새 글이 오면 아래로 밀려요.</p>
      <NoticesAdmin boards={boards.map((b) => ({ id: b.id, name: b.name }))} notices={notices.map((n) => ({ sk: n.sk, scope: n.scope, where: where(n.scope), title: n.title, at: n.at.slice(0, 10).replace(/-/g, ".") }))} />
    </>
  );
}
