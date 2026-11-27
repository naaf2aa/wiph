import { redirect } from "next/navigation";
import { UpdateAdmin } from "@/components/admin/UpdateAdmin";
import { currentUser } from "@/lib/auth/session";
import { CORE } from "@/core";
import { deployState, infraState, isOneClick, stackUpdateLink } from "@/lib/deploy";
import { checkUpdates } from "@/lib/updates";

export const metadata = { title: "업데이트" };

export default async function AdminUpdate() {
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  if (!isOneClick()) redirect("/admin");
  const [upd, infra, dep] = await Promise.all([checkUpdates().catch(() => null), infraState(), deployState()]);
  const latest = upd?.latest ?? null;
  const needStack = !!latest && (upd?.template ?? 0) > (infra.template ?? 0);
  return (
    <>
      <h1>업데이트</h1>
      <p className="lead">새 버전이 나오면 여기서 올려요. 글과 설정은 그대로이고, 데이터 변경은 새 버전이 처음 뜰 때 자동으로 실행돼요.</p>
      <UpdateAdmin current={CORE.version} latest={latest} releases={upd?.newer ?? []} needStack={needStack} stackLink={needStack && infra.stackId && latest ? stackUpdateLink(infra.stackId, latest) : null} init={dep} />
    </>
  );
}
