import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { CORE, coreLabel } from "@/core";
import { UpdateNotice } from "@/components/admin/UpdateNotice";
import { isOneClick } from "@/lib/deploy";
import { DOCKER } from "@/lib/aws";
import { isMakerSite } from "@/lib/installs";
import { checkUpdates } from "@/lib/updates";
import { schemaState } from "@/lib/migrations";
import { currentUser } from "@/lib/auth/session";
import { OTP_REQUIRED } from "@/lib/auth/users";
import { getSite } from "@/lib/brand";
import { I18nProvider } from "@/i18n/client";
import { dictFor, getLang, getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("admin");
  return { title: { default: t("admin.admin"), template: t("admin.sAdmin", { name: (await getSite()).name }) }, robots: { index: false } };
}

// 관리 화면: 관리자·운영진 + OTP 확인된 세션만 연다.
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const t = await getT("admin");
  const c = await currentUser();
  if (!c) redirect("/login?next=/admin");
  if (!OTP_REQUIRED(c.user.grade)) redirect("/");
  if (!c.user.otp && !c.user.passkey) redirect("/otp/setup?next=/admin");
  if (!c.session.otpVerified) redirect("/login?next=/admin");
  const [upd, schema, lang] = await Promise.all([checkUpdates().catch(() => null), schemaState().catch(() => null), getLang()]);
  return (
    <I18nProvider lang={lang} bundle="admin" dict={dictFor(lang, "admin")}>
    <div className="admin">
      {schema?.error && <div className="banner warn"><span><b>{t("admin.migrationStopped")}</b> {t("admin.fixTheProblemAnd", { error: schema.error })}</span></div>}
      {upd && upd.newer.length > 0 && <UpdateNotice latest={upd.latest} current={CORE.version} releases={upd.newer} oneClick={isOneClick()} docker={DOCKER} />}
      <AdminTabs oneClick={isOneClick()} maker={isMakerSite()} />{children}<p className="core-ver num">{coreLabel()}</p>
    </div>
    </I18nProvider>
  );
}
