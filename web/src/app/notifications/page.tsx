import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { listNotifs } from "@/lib/notify";
import { unreadDms } from "@/lib/messages";
import { MarkRead } from "./MarkRead";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";
import { fmtShort, type Zone } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";

type T = Awaited<ReturnType<typeof getT<"public">>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("public");
  return { title: t("notif.title"), robots: { index: false } };
}


function when(iso: string, t: T, z: Zone) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return t("time.justNow");
  if (m < 60) return t("time.minutesAgo", { n: m });
  if (m < 1440) return t("time.hoursAgo", { n: Math.floor(m / 60) });
  return fmtShort(iso, z);
}

export default async function NotificationsPage() {
  const c = await currentUser();
  if (!c) redirect("/login?next=/notifications");
  const [t, z] = await Promise.all([getT("public"), getZone()]);
  const [list, dms] = await Promise.all([listNotifs(c.user.sub), unreadDms(c.user.sub).catch(() => 0)]);
  return (
    <article className="page notif-page">
      <h1>{t("notif.title")}</h1>
      <p className="lead">{t("notif.lead")}</p>
      <p className="notif-dm"><Link className="btn" href="/messages">{dms ? t("notif.dmsUnread", { n: dms }) : t("shell.dms")}</Link></p>
      {list.length ? (
        <ul className="notif-list">
          {list.map((n) => (
            <li key={n.sk} className={n.read ? "" : "unread"}>
              <Link href={n.href}>
                <span className="who">{rich(t(`notif.what.${n.type}`), { from: <b>{n.from}</b> })}</span>
                <span className="what">{n.title}</span>
                <span className="snip">{n.snippet}</span>
                <span className="at num">{when(n.at, t, z)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className="empty"><span>{t("notif.empty")}</span></div>}
      <MarkRead any={list.some((n) => !n.read)} />
    </article>
  );
}
