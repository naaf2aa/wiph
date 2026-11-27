import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { JoinForm } from "@/components/Passkey";
import { safeNext } from "@/lib/auth/safe-next";
import { currentUser } from "@/lib/auth/session";
import { setupPending } from "@/lib/auth/setup-code";
import { getSite } from "@/lib/brand";

export const metadata: Metadata = { title: "가입", robots: { index: false } };

// 패스키로 가입. 원클릭 설치 직후(관리자가 없고 설치 코드가 있을 때)에는 설치 코드 칸이 나오고, 그 사람이 관리자가 된다
export default async function JoinPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  if (await currentUser()) redirect("/me");
  const setup = await setupPending();
  const name = (await getSite()).name;
  return (
    <div className="auth">
      <h1>{setup ? "관리자 만들기" : "가입"}</h1>
      <p>{setup ? `${name}을(를) 설치했어요. 설치 코드와 닉네임을 넣고, 이 기기에 패스키를 만들면 관리자 계정이 생겨요.` : `${name}에 패스키로 가입해요. 비밀번호를 따로 만들지 않아요.`}</p>
      <JoinForm next={next} setup={setup} />
      {!setup && <p className="hint">이미 가입했다면 <Link href={`/login${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}>로그인</Link>해 주세요.</p>}
    </div>
  );
}
