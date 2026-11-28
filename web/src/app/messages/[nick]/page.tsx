import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DmThreadPage } from "@/components/DmThreadPage";
import { currentUser } from "@/lib/auth/session";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("public");
  return { title: t("me.dm.title"), robots: { index: false } };
}

// 주소로 바로 들어온 경우(푸시 알림 등). 화면 안에서는 쪽지함 팝업이 대신 열린다
export default async function ThreadPage({ params }: { params: Promise<{ nick: string }> }) {
  const nick = decodeURIComponent((await params).nick);
  const c = await currentUser();
  if (!c?.user.nick) redirect(`/login?next=${encodeURIComponent(`/messages/${nick}`)}`);
  if (nick.toLowerCase() === c.user.nick.toLowerCase()) redirect("/messages");
  return <div className="admin me dm-page"><DmThreadPage nick={nick} /></div>;
}
