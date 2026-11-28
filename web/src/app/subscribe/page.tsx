import { getSite } from "@/lib/brand";
import type { Metadata } from "next";
import { SubscribeAction } from "@/components/Follow";
import { subByToken } from "@/lib/mail";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("public");
  return { title: t("subscribe.subscription"), robots: { index: false } };
}

// 확인 메일·새 글 메일의 링크로 온다. 메일 보안 검사기가 링크를 미리 열어도 바뀌지 않게 버튼을 눌러야 처리한다.
export default async function SubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT("public");
  const sp = (await searchParams) as { c?: string; u?: string };
  const token = sp.c ?? sp.u ?? "";
  const s = token ? await subByToken(token) : null;
  return (
    <div className="admin me sub-page">
      <h1>{sp.c ? t("subscribe.confirmSubscription") : t("subscribe.unsubscribe")}</h1>
      {!s ? <p className="lead">{t("subscribe.thisLinkHasExpired")}{sp.c ? t("subscribe.pleaseSubscribeAgainFrom") : ""}</p>
        : sp.c ? (s.status === "active" ? <p className="lead">{t("subscribe.youreAlreadySubscribedWell", { name: (await getSite()).name })}</p> : <SubscribeAction kind="confirm" token={token} email={s.email} />)
        : <SubscribeAction kind="unsub" token={token} email={s.email} />}
    </div>
  );
}
