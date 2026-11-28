import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SavedList } from "@/components/SavedList";
import { currentUser } from "@/lib/auth/session";
import { listSaved } from "@/lib/saved";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("public");
  return { title: t("me.saved.title"), robots: { index: false } };
}

export default async function SavedPage() {
  const t = await getT("public");
  const c = await currentUser();
  if (!c) redirect(`/login?next=${encodeURIComponent("/me/saved")}`);
  const items = await listSaved(c.user.sub);
  return (
    <div className="admin me">
      <Link className="bpost-board" href="/me">{t("me.title")}</Link>
      <h1>{t("me.saved.title")}</h1>
      <p className="lead">{t("meSaved.postsYouSavedOnly")}</p>
      <SavedList items={items.map((i) => ({ ...i, at: i.at.slice(0, 10).replace(/-/g, ".") }))} />
    </div>
  );
}
