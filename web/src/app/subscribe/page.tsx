import { getSite } from "@/lib/brand";
import type { Metadata } from "next";
import { SubscribeAction } from "@/components/Follow";
import { subByToken } from "@/lib/mail";

export const metadata: Metadata = { title: "구독", robots: { index: false } };

// 확인 메일·새 글 메일의 링크로 온다. 메일 보안 검사기가 링크를 미리 열어도 바뀌지 않게 버튼을 눌러야 처리한다.
export default async function SubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = (await searchParams) as { c?: string; u?: string };
  const token = sp.c ?? sp.u ?? "";
  const s = token ? await subByToken(token) : null;
  return (
    <div className="admin me sub-page">
      <h1>{sp.c ? "구독 확인" : "구독 그만하기"}</h1>
      {!s ? <p className="lead">링크가 만료됐거나 이미 처리됐어요.{sp.c ? " 글 아래 구독 칸에서 다시 신청해 주세요." : ""}</p>
        : sp.c ? (s.status === "active" ? <p className="lead">이미 구독 중이에요. {(await getSite()).name}의 새 글을 메일로 보내 드릴게요.</p> : <SubscribeAction kind="confirm" token={token} email={s.email} />)
        : <SubscribeAction kind="unsub" token={token} email={s.email} />}
    </div>
  );
}
