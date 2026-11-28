import { getSite } from "@/lib/brand";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/auth/safe-next";
import { currentUser } from "@/lib/auth/session";
import { enabledProviders } from "@/lib/auth/providers";
import { setupPending } from "@/lib/auth/setup-code";
import { PasskeyLogin } from "@/components/Passkey";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";

const MARK = { google: "G", kakao: "K", naver: "N" } as const;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("public"))("shell.login"), robots: { index: false } };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const t = await getT("public");
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  if (await currentUser()) redirect("/me");
  if (await setupPending()) redirect("/join");
  const error = typeof sp.error === "string" ? sp.error : "";
  const providers = await enabledProviders();
  const names = providers.map((p) => t(`provider.${p}`)).join(t("login.joiner"));
  return (
    <div className="auth">
      <h1>{t("shell.login")}</h1>
      <p>{names ? t("login.leadWith", { name: (await getSite()).name, names }) : t("login.lead", { name: (await getSite()).name })}</p>
      {error && <div className="banner warn" role="alert"><span>{error}</span></div>}
      <div className="login-btns">
        <PasskeyLogin next={next} primary={!providers.length} />
        {providers.map((p) => (
          <a key={p} className={`gbtn gbtn-${p}`} href={`/api/auth/login?provider=${p}&next=${encodeURIComponent(next)}`}>
            <span className="gmark" aria-hidden="true">{MARK[p]}</span>{t("login.continueWith", { provider: t(`provider.${p}`) })}
          </a>
        ))}
      </div>
      <p className="hint">{t("login.passkeyAbout")}{providers.length > 0 && ` ${t("login.providerAbout")}`} {rich(t("login.more"), { privacy: <Link href="/privacy">{t("shell.privacy")}</Link> })}</p>
    </div>
  );
}
