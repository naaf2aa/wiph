import { redirect } from "next/navigation";
import { LoginKeysAdmin } from "@/components/admin/LoginKeysAdmin";
import { currentUser } from "@/lib/auth/session";
import { callbackUrl, loginKeyState } from "@/lib/auth/providers";
import { getSite } from "@/lib/brand";
import { SITE_URL } from "@/lib/aws";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminLogin.login") };
}

export default async function AdminLogin() {
  const t = await getT("admin");
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const [state, sv] = await Promise.all([loginKeyState(), getSite()]);
  return (
    <>
      <h1>{t("adminLogin.login")}</h1>
      <p className="lead">{t("adminLogin.passkeysAreAlwaysOn")}</p>
      <LoginKeysAdmin init={state} site={{ name: sv.name, url: SITE_URL, privacy: `${SITE_URL}/privacy` }} callbacks={{ google: callbackUrl("google"), kakao: callbackUrl("kakao"), naver: callbackUrl("naver") }} />
    </>
  );
}
