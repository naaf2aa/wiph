import { redirect } from "next/navigation";
import { AiManage } from "@/components/admin/AiManage";
import { AI_PROVIDERS, resolveAi } from "@/lib/ai";
import { currentUser } from "@/lib/auth/session";

export const metadata = { title: "AI 정리" };

export default async function AdminAiManage() {
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const ai = await resolveAi(me.user.sub, me.user.grade).catch(() => null);
  return (
    <>
      <h1>AI 정리</h1>
      <p className="lead">부탁을 적으면 AI가 블로그 글, 게시판 글, 댓글 중에서 맞는 것을 골라 이유와 함께 보여 줘요. <b>AI는 고르기만 하고</b>, 지우거나 비공개로 바꾸는 건 목록을 확인한 뒤 관리자가 직접 눌러요. 관리자의 AI 키로 돌고, 한 번에 최근 400개까지 살펴요.</p>
      <AiManage aiName={ai ? `${AI_PROVIDERS[ai.cfg.provider].name} · ${ai.cfg.model}` : null} />
    </>
  );
}
