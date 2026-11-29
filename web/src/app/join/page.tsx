import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { JoinForm } from "@/components/Passkey";
import { DOCKER } from "@/lib/aws";
import { safeNext } from "@/lib/auth/safe-next";
import { currentUser } from "@/lib/auth/session";
import { setupPending } from "@/lib/auth/setup-code";
import { getSite } from "@/lib/brand";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("public"))("join.title"), robots: { index: false } };
}

// 패스키로 가입. 원클릭 설치 직후(관리자가 없고 설치 코드가 있을 때)에는 설치 코드 칸이 나오고, 그 사람이 관리자가 된다
export default async function JoinPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT("public");
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  if (await currentUser()) redirect("/me");
  const setup = await setupPending();
  const name = (await getSite()).name;
  return (
    <div className="auth">
      <h1>{setup ? t("join.setupTitle") : t("join.title")}</h1>
      <p>{setup ? t("join.setupLead", { name }) : t("join.lead", { name })}</p>
      <JoinForm next={next} setup={setup} docker={DOCKER} />
      {!setup && <p className="hint">{rich(t("join.already"), { login: <Link href={`/login${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}>{t("shell.login")}</Link> })}</p>}
    </div>
  );
}
