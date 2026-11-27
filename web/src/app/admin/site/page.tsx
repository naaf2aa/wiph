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

const DEFAULT_SKIN = { id: "default", name: "기본", ex: "읽기 중심. 흰 바탕, 위쪽 메뉴, 첫 화면은 글 목록과 오른쪽 둘러보기.", logo: false };

export const metadata = { title: "사이트" };

export default async function AdminSite() {
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const [b, sv, tskins] = await Promise.all([getBrand(), getSite(), listSkins().catch(() => [])]);
  const tvalues = Object.fromEntries(await Promise.all(tskins.map(async (t) => [t.id, await getValues(t.id).catch(() => ({}))] as const)));
  return (
    <>
      <h1>사이트</h1>
      <p className="lead">사이트 이름, 로고, 파비콘, {siteSkin ? "스킨, " : ""}강조색을 바꿔요. 저장하면 다시 배포하지 않아도 바로 바뀌어요. 칸을 비우면 설치할 때 정한 값({site.name})으로 돌아가요.</p>
      <SiteAdmin
        brand={{ name: b.name ?? "", description: b.description ?? "", about: b.about ?? "", operator: b.operator ?? "", contact: b.contact ?? "", privacyEffective: b.privacyEffective ?? "", since: b.since ? String(b.since) : "", skin: sv.skin, accent: b.accent ?? "", accentDark: b.accentDark ?? "" }}
        defaults={{ name: site.name, description: site.description, about: site.about, operator: site.operator, contact: site.contact.privacy, privacyEffective: site.privacyEffective, since: String(site.since) }}
        logo={b.logo ?? null} favicon={b.favicon?.key ?? null} preview={{ name: sv.name, logo: sv.logo }}
        skins={siteSkin ? [DEFAULT_SKIN, { id: siteSkin.id, name: siteSkin.name, ex: siteSkin.ex, logo: !!siteSkin.Logo }] : [DEFAULT_SKIN]}
      />
      {isOneClick() && <DomainAdmin />}
      <TSkinAdmin skins={tskins} values={tvalues} active={b.skin ?? site.skin ?? "default"} preview={sv.skin !== (b.skin ?? site.skin ?? "default") ? sv.skin : null} />
    </>
  );
}
