import { redirect } from "next/navigation";
import { AdsAdmin } from "@/components/admin/AdsAdmin";
import { getAds } from "@/lib/ads";
import { currentUser } from "@/lib/auth/session";
import { SITE_URL } from "@/site";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminAds.ads") };
}

export default async function AdminAds() {
  const t = await getT("admin");
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const a = await getAds();
  return (
    <>
      <h1>{t("adminAds.ads")}</h1>
      <p className="lead">{t("adminAds.addGoogleAdsenseAds")}</p>
      <AdsAdmin init={{ client: a.client ?? "", on: !!a.on, auto: !!a.auto, slots: { mid: a.slots?.mid ?? "", end: a.slots?.end ?? "", board: a.slots?.board ?? "" } }} siteUrl={SITE_URL} />
    </>
  );
}
