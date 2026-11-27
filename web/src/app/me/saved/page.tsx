import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SavedList } from "@/components/SavedList";
import { currentUser } from "@/lib/auth/session";
import { listSaved } from "@/lib/saved";

export const metadata: Metadata = { title: "읽기 목록", robots: { index: false } };

export default async function SavedPage() {
  const c = await currentUser();
  if (!c) redirect(`/login?next=${encodeURIComponent("/me/saved")}`);
  const items = await listSaved(c.user.sub);
  return (
    <div className="admin me">
      <Link className="bpost-board" href="/me">내 정보</Link>
      <h1>읽기 목록</h1>
      <p className="lead">저장한 글이에요. 나에게만 보여요. 글이 지워지거나 비공개가 되면 열리지 않을 수 있어요.</p>
      <SavedList items={items.map((i) => ({ ...i, at: i.at.slice(0, 10).replace(/-/g, ".") }))} />
    </div>
  );
}
