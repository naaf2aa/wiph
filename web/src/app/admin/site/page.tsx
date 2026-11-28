import { redirect } from "next/navigation";
import { SiteAdmin } from "@/components/admin/SiteAdmin";
import { currentUser } from "@/lib/auth/session";
import { getBrand, getSite } from "@/lib/brand";
import { site } from "@/site";
import { siteSkin } from "@/skins/site";
import { TSkinAdmin } from "@/components/admin/TSkinAdmin";
import { getValues, listSkins } from "@/lib/tskin";
import { DomainAdmin } from "@/components/admin/DomainAdmin";
import { isOneClick } from "@/lib/deploy";
import { LangTzAdmin } from "@/components/admin/LangTzAdmin";
import { getT } from "@/i18n/server";

const nowMs = () => Date.now();


export async function generateMetadata() {
  return { title: (await getT("admin"))("adminSite.title") };
}

export default async function AdminSite() {
  const t = await getT("admin");
  const defaultSkin = { id: "default", name: t("adminSite.defaultSkin"), ex: t("adminSite.defaultSkinEx"), logo: false };
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const [b, sv, tskins] = await Promise.all([getBrand(), getSite(), listSkins().catch(() => [])]);
  const tvalues = Object.fromEntries(await Promise.all(tskins.map(async (t) => [t.id, await getValues(t.id).catch(() => ({}))] as const)));
  return (
    <>
      <h1>{t("adminSite.title")}</h1>
      <p className="lead">{t(siteSkin ? "adminSite.leadSkin" : "adminSite.lead", { name: site.name })}</p>
      <SiteAdmin
        brand={{ name: b.name ?? "", description: b.description ?? "", about: b.about ?? "", operator: b.operator ?? "", contact: b.contact ?? "", privacyEffective: b.privacyEffective ?? "", since: b.since ? String(b.since) : "", skin: sv.skin, accent: b.accent ?? "", accentDark: b.accentDark ?? "" }}
        defaults={{ name: site.name, description: site.description, about: site.about, operator: site.operator, contact: site.contact.privacy, privacyEffective: site.privacyEffective, since: String(site.since) }}
        logo={b.logo ?? null} favicon={b.favicon?.key ?? null} preview={{ name: sv.name, logo: sv.logo }}
        skins={siteSkin ? [defaultSkin, { id: siteSkin.id, name: siteSkin.name, ex: siteSkin.ex, logo: !!siteSkin.Logo }] : [defaultSkin]}
      />
      <LangTzAdmin lang={sv.lang} timeZone={sv.timeZone} now={nowMs()} />
      {isOneClick() && <DomainAdmin />}
      <TSkinAdmin skins={tskins} values={tvalues} active={b.skin ?? site.skin ?? "default"} preview={sv.skin !== (b.skin ?? site.skin ?? "default") ? sv.skin : null} />
    </>
  );
}
