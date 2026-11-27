import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { CORE, coreLabel } from "@/core";
import { UpdateNotice } from "@/components/admin/UpdateNotice";
import { isOneClick } from "@/lib/deploy";
import { isMakerSite } from "@/lib/installs";
import { checkUpdates } from "@/lib/updates";
import { schemaState } from "@/lib/migrations";
import { currentUser } from "@/lib/auth/session";
import { OTP_REQUIRED } from "@/lib/auth/users";
import { getSite } from "@/lib/brand";

export async function generateMetadata(): Promise<Metadata> {
  return { title: { default: "관리", template: `%s · 관리 · ${(await getSite()).name}` }, robots: { index: false } };
}

// 관리 화면: 관리자·운영진 + OTP 확인된 세션만 연다.
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const c = await currentUser();
  if (!c) redirect("/login?next=/admin");
  if (!OTP_REQUIRED(c.user.grade)) redirect("/");
  if (!c.user.otp && !c.user.passkey) redirect("/otp/setup?next=/admin");
  if (!c.session.otpVerified) redirect("/login?next=/admin");
  const [upd, schema] = await Promise.all([checkUpdates().catch(() => null), schemaState().catch(() => null)]);
  return (
    <div className="admin">
      {schema?.error && <div className="banner warn"><span><b>데이터 변경이 멈췄어요.</b> {schema.error} 문제를 고친 뒤 다시 배포하면 이어서 실행해요.</span></div>}
      {upd && upd.newer.length > 0 && <UpdateNotice latest={upd.latest} current={CORE.version} releases={upd.newer} oneClick={isOneClick()} />}
      <AdminTabs oneClick={isOneClick()} maker={isMakerSite()} />{children}<p className="core-ver num">{coreLabel()}</p>
    </div>
  );
}
