import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { inbox } from "@/lib/messages";
import { kstMdhm } from "@/lib/kst";

export const metadata: Metadata = { title: "쪽지", robots: { index: false } };

export default async function MessagesPage() {
  const c = await currentUser();
  if (!c?.user.nick) redirect(`/login?next=${encodeURIComponent("/messages")}`);
  const list = await inbox(c.user.sub);
  return (
    <div className="admin me">
      <h1>쪽지</h1>
      <p className="lead">회원끼리 주고받는 1:1 쪽지예요. 운영진도 내용을 보지 않아요. 댓글이나 글쓴이 이름 옆 &ldquo;쪽지&rdquo;로 보낼 수 있어요. 받고 싶지 않으면 <Link href="/me#dm">내 정보</Link>에서 끌 수 있어요.</p>
      {list.length ? (
        <ul className="dm-list">
          {list.map((x) => (
            <li key={x.other} className={x.unread ? "unread" : ""}>
              <Link href={`/messages/${encodeURIComponent(x.nick)}`}>
                <span className="c-av">{x.nick[0]}</span>
                <span className="dm-l"><b>{x.nick}</b><span className="hint">{x.last}</span></span>
                <span className="dm-r"><span className="num hint">{kstMdhm(x.at)}</span>{x.unread > 0 && <span className="dm-n num">{x.unread}</span>}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className="empty"><span>아직 주고받은 쪽지가 없어요.</span></div>}
    </div>
  );
}
