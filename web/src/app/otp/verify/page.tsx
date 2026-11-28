import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OtpVerifyForm } from "@/components/AuthForms";
import { safeNext } from "@/lib/auth/safe-next";
import { getSession } from "@/lib/auth/session";
import { getUser } from "@/lib/auth/users";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("public"))("otpVerify.title"), robots: { index: false } };
}

export default async function OtpVerifyPage({ searchParams }: PageProps<"/otp/verify">) {
  const t = await getT("public");
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.stage !== "otp") redirect(next);
  const u = await getUser(s.sub);
  return (
    <div className="auth">
      <h1>{t("otpVerify.title")}</h1>
      <p>{t("otpVerify.lead", { nick: u?.nick ?? "" })}</p>
      <OtpVerifyForm next={next} />
      <p className="hint">{t("otpVerify.lost")}</p>
    </div>
  );
}
