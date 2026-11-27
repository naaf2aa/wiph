import { redirect } from "next/navigation";
import { LoginKeysAdmin } from "@/components/admin/LoginKeysAdmin";
import { currentUser } from "@/lib/auth/session";
import { callbackUrl, loginKeyState } from "@/lib/auth/providers";
import { getSite } from "@/lib/brand";
import { SITE_URL } from "@/lib/aws";

export const metadata = { title: "로그인" };

export default async function AdminLogin() {
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const [state, sv] = await Promise.all([loginKeyState(), getSite()]);
  return (
    <>
      <h1>로그인</h1>
      <p className="lead">패스키는 늘 켜져 있어요. Google·카카오·네이버 로그인을 더하려면 각 회사의 개발자 화면에서 &ldquo;로그인 앱&rdquo;을 만들고, 받은 키를 여기에 넣어요. 하나에 10~20분쯤 걸려요.</p>
      <LoginKeysAdmin init={state} site={{ name: sv.name, url: SITE_URL, privacy: `${SITE_URL}/privacy` }} callbacks={{ google: callbackUrl("google"), kakao: callbackUrl("kakao"), naver: callbackUrl("naver") }} />
    </>
  );
}
