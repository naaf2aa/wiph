import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OtpVerifyForm } from "@/components/AuthForms";
import { safeNext } from "@/lib/auth/safe-next";
import { getSession } from "@/lib/auth/session";
import { getUser } from "@/lib/auth/users";

export const metadata: Metadata = { title: "2단계 인증", robots: { index: false } };

export default async function OtpVerifyPage({ searchParams }: PageProps<"/otp/verify">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.stage !== "otp") redirect(next);
  const u = await getUser(s.sub);
  return (
    <div className="auth">
      <h1>2단계 인증</h1>
      <p>{u?.nick} 님, 인증 앱에 뜬 6자리 숫자를 넣어 주세요.</p>
      <OtpVerifyForm next={next} />
      <p className="hint">복구 코드도 모두 잃어버렸다면 관리자에게 OTP 초기화를 요청하세요.</p>
    </div>
  );
}
