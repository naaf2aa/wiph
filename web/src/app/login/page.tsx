import { getSite } from "@/lib/brand";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/auth/safe-next";
import { currentUser } from "@/lib/auth/session";
import { enabledProviders, PROVIDER_NAME } from "@/lib/auth/providers";
import { setupPending } from "@/lib/auth/setup-code";
import { PasskeyLogin } from "@/components/Passkey";

const MARK = { google: "G", kakao: "K", naver: "N" } as const;

export const metadata: Metadata = { title: "로그인", robots: { index: false } };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  if (await currentUser()) redirect("/me");
  if (await setupPending()) redirect("/join");
  const error = typeof sp.error === "string" ? sp.error : "";
  const providers = await enabledProviders();
  const names = providers.map((p) => PROVIDER_NAME[p]).join("·");
  return (
    <div className="auth">
      <h1>로그인</h1>
      <p>{(await getSite()).name}는 {names ? `패스키나 ${names} 계정으로` : "패스키로"} 가입하고 로그인해요. 비밀번호를 따로 만들지 않아요.</p>
      {error && <div className="banner warn" role="alert"><span>{error}</span></div>}
      <div className="login-btns">
        <PasskeyLogin next={next} primary={!providers.length} />
        {providers.map((p) => (
          <a key={p} className={`gbtn gbtn-${p}`} href={`/api/auth/login?provider=${p}&next=${encodeURIComponent(next)}`}>
            <span className="gmark" aria-hidden="true">{MARK[p]}</span>{PROVIDER_NAME[p]}로 계속하기
          </a>
        ))}
      </div>
      <p className="hint">패스키는 이 기기의 지문·얼굴·화면 잠금으로 로그인하는 방법이에요. 사이트는 공개 열쇠만 저장해요.{providers.length > 0 && " 다른 서비스로 처음 로그인하면 닉네임을 정하는 화면으로 넘어가요. 그 서비스에서는 계정 고유 번호와 이메일 주소(주는 경우)만 받고, 이름과 프로필 사진은 받지 않아요."} 자세한 내용은 <Link href="/privacy">개인정보처리방침</Link>에 있어요.</p>
    </div>
  );
}
