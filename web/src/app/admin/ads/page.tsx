import { redirect } from "next/navigation";
import { AdsAdmin } from "@/components/admin/AdsAdmin";
import { getAds } from "@/lib/ads";
import { currentUser } from "@/lib/auth/session";
import { SITE_URL } from "@/site";

export const metadata = { title: "광고" };

export default async function AdminAds() {
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const a = await getAds();
  return (
    <>
      <h1>광고</h1>
      <p className="lead">구글 애드센스를 붙여요. 광고는 글·게시판처럼 누구나 보는 화면에만 나오고, 관리·내 정보·로그인 화면에는 나오지 않아요. 광고 수익은 라이선스에서 허용한 개인 블로그 수익이에요.</p>
      <AdsAdmin init={{ client: a.client ?? "", on: !!a.on, auto: !!a.auto, slots: { mid: a.slots?.mid ?? "", end: a.slots?.end ?? "", board: a.slots?.board ?? "" } }} siteUrl={SITE_URL} />
    </>
  );
}
