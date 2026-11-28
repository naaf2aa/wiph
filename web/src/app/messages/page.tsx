import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { inbox } from "@/lib/messages";
import { fmtMdhm } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("public");
  return { title: t("me.dm.title"), robots: { index: false } };
}

export default async function MessagesPage() {
  const t = await getT("public");
  const z = await getZone();
  const c = await currentUser();
  if (!c?.user.nick) redirect(`/login?next=${encodeURIComponent("/messages")}`);
  const list = await inbox(c.user.sub);
  return (
    <div className="admin me">
      <h1>{t("me.dm.title")}</h1>
      <p className="lead">{rich(t("messages.privateOneToOne"), { link: <Link href="/me#dm">{t("me.title")}</Link> })}</p>
      {list.length ? (
        <ul className="dm-list">
          {list.map((x) => (
            <li key={x.other} className={x.unread ? "unread" : ""}>
              <Link href={`/messages/${encodeURIComponent(x.nick)}`}>
                <span className="c-av">{x.nick[0]}</span>
                <span className="dm-l"><b>{x.nick}</b><span className="hint">{x.last}</span></span>
                <span className="dm-r"><span className="num hint">{fmtMdhm(x.at, z)}</span>{x.unread > 0 && <span className="dm-n num">{x.unread}</span>}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className="empty"><span>{t("messages.noMessagesYet")}</span></div>}
    </div>
  );
}
