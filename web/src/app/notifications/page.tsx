import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { listNotifs, type NotifType } from "@/lib/notify";
import { unreadDms } from "@/lib/messages";
import { MarkRead } from "./MarkRead";

export const metadata: Metadata = { title: "알림", robots: { index: false } };

const WHAT: Record<NotifType, string> = { comment: "내 글에 댓글을 달았어요", reply: "내 댓글에 답글을 달았어요", mention: "댓글에서 나를 불렀어요" };

function when(iso: string) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  if (m < 1440) return `${Math.floor(m / 60)}시간 전`;
  const k = new Date(Date.parse(iso) + 9 * 3600000);
  return `${k.getUTCMonth() + 1}.${k.getUTCDate()}`;
}

export default async function NotificationsPage() {
  const c = await currentUser();
  if (!c) redirect("/login?next=/notifications");
  const [list, dms] = await Promise.all([listNotifs(c.user.sub), unreadDms(c.user.sub).catch(() => 0)]);
  return (
    <article className="page notif-page">
      <h1>알림</h1>
      <p className="lead">내 글에 달린 댓글, 내 댓글의 답글, 나를 부른 댓글을 알려 드려요. 90일이 지난 알림은 지워져요.</p>
      <p className="notif-dm"><Link className="btn" href="/messages">쪽지함{dms ? ` · 안 읽은 쪽지 ${dms}통` : ""}</Link></p>
      {list.length ? (
        <ul className="notif-list">
          {list.map((n) => (
            <li key={n.sk} className={n.read ? "" : "unread"}>
              <Link href={n.href}>
                <span className="who"><b>{n.from}</b> 님이 {WHAT[n.type]}</span>
                <span className="what">{n.title}</span>
                <span className="snip">{n.snippet}</span>
                <span className="at num">{when(n.at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className="empty"><span>아직 알림이 없어요.</span></div>}
      <MarkRead any={list.some((n) => !n.read)} />
    </article>
  );
}
