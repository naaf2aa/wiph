import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NickForm } from "@/components/AuthForms";
import { safeNext } from "@/lib/auth/safe-next";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "닉네임 정하기", robots: { index: false } };

export default async function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.stage !== "nick") redirect("/me");
  return (
    <div className="auth">
      <h1>닉네임 정하기</h1>
      <p>글과 댓글에는 닉네임만 보여요. 나중에 30일에 한 번 바꿀 수 있어요.</p>
      <NickForm next={next} />
    </div>
  );
}
