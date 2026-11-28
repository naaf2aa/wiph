import { redirect } from "next/navigation";
import { AiManage } from "@/components/admin/AiManage";
import { AI_PROVIDERS, resolveAi } from "@/lib/ai";
import { currentUser } from "@/lib/auth/session";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminAiManage.aiCleanup") };
}

export default async function AdminAiManage() {
  const t = await getT("admin");
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const ai = await resolveAi(me.user.sub, me.user.grade).catch(() => null);
  return (
    <>
      <h1>{t("adminAiManage.aiCleanup")}</h1>
      <p className="lead">{rich(t("adminAiManage.describeWhatYoureLooking"), { b: <b>{t("adminAiManage.aiOnlyPicks")}</b> })}</p>
      <AiManage aiName={ai ? `${AI_PROVIDERS[ai.cfg.provider].name} · ${ai.cfg.model}` : null} />
    </>
  );
}
