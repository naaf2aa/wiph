import { redirect } from "next/navigation";
import { AccessAdmin } from "@/components/admin/AccessAdmin";
import { boardRules, catRules } from "@/lib/access";
import { currentUser } from "@/lib/auth/session";
import { getBoards } from "@/lib/boards";
import { getCategories, isArchived } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";

export async function generateMetadata() {
  const tt = await getT("admin");
  return { title: tt("adminAccess.permissions") };
}

export default async function AdminAccess() {
  const tt = await getT("admin");
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const [cats, boards, settings] = await Promise.all([getCategories(), getBoards(), getSettings()]);
  const tops = cats.filter((c) => !c.parent);
  const order = tops.flatMap((t) => [t, ...cats.filter((c) => c.parent === t.id)]);
  return (
    <>
      <h1>{tt("adminAccess.permissions")}</h1>
      <p className="lead">{rich(tt("adminAccess.forEachPlaceChoose"), { b: <b>{tt("adminAccess.ifYouRestrictReading")}</b> })}</p>
      <AccessAdmin
        cats={order.map((c) => {
          const r = catRules(c.id, cats, settings.blogAi);
          return { id: c.id, name: c.name, child: !!c.parent, archived: isArchived(cats, c.id), own: { read: c.read, comment: c.comment, aiComment: c.aiComment, bots: c.bots }, rules: r };
        })}
        boards={boards.map((b) => ({ id: b.id, name: b.name, rules: boardRules(b) }))}
      />
    </>
  );
}
