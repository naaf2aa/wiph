import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NickForm } from "@/components/AuthForms";
import { safeNext } from "@/lib/auth/safe-next";
import { getSession } from "@/lib/auth/session";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("public"))("welcome.title"), robots: { index: false } };
}

export default async function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  const t = await getT("public");
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.stage !== "nick") redirect("/me");
  return (
    <div className="auth">
      <h1>{t("welcome.title")}</h1>
      <p>{t("welcome.lead")}</p>
      <NickForm next={next} />
    </div>
  );
}
