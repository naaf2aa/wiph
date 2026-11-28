import { redirect } from "next/navigation";
import { UpdateAdmin } from "@/components/admin/UpdateAdmin";
import { currentUser } from "@/lib/auth/session";
import { CORE } from "@/core";
import { deployState, infraState, isOneClick, stackUpdateLink } from "@/lib/deploy";
import { checkUpdates } from "@/lib/updates";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminUpdate.update") };
}

export default async function AdminUpdate() {
  const t = await getT("admin");
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  if (!isOneClick()) redirect("/admin");
  const [upd, infra, dep] = await Promise.all([checkUpdates().catch(() => null), infraState(), deployState()]);
  const latest = upd?.latest ?? null;
  const needStack = !!latest && (upd?.template ?? 0) > (infra.template ?? 0);
  return (
    <>
      <h1>{t("adminUpdate.update")}</h1>
      <p className="lead">{t("adminUpdate.installNewVersionsHere")}</p>
      <UpdateAdmin current={CORE.version} latest={latest} releases={upd?.newer ?? []} needStack={needStack} stackLink={needStack && infra.stackId && latest ? stackUpdateLink(infra.stackId, latest) : null} init={dep} />
    </>
  );
}
