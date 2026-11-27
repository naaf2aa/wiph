import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { OtpSetupForm } from "@/components/AuthForms";
import { Icon } from "@/components/Icon";
import { pendingSetup } from "@/lib/auth/otp";
import { safeNext } from "@/lib/auth/safe-next";
import { currentUser } from "@/lib/auth/session";
import { GRADE_NAME, OTP_REQUIRED, otpState } from "@/lib/auth/users";
import { kstDate } from "@/lib/sun";

export const metadata: Metadata = { title: "보안 설정 (OTP)", robots: { index: false } };

export default async function OtpSetupPage({ searchParams }: PageProps<"/otp/setup">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/me");
  const c = await currentUser();
  if (!c) redirect(`/login?next=${encodeURIComponent("/otp/setup")}`);
  const u = c.user;
  const st = otpState(u);
  if (st === "on") {
    return (
      <div className="admin otp">
        <h1>보안 설정 (OTP)</h1>
        <div className="banner"><Icon name="lock" /><span>이미 설정했어요. 휴대폰을 바꿨다면 관리자에게 OTP 초기화를 요청한 뒤 다시 설정해 주세요.</span></div>
        <Link className="btn quiet" href="/me">내 정보로</Link>
      </div>
    );
  }
  const { qrSvg, key } = await pendingSetup(u);
  const required = OTP_REQUIRED(u.grade);
  return (
    <div className="admin otp">
      <h1>보안 설정 (OTP)</h1>
      <p className="lead">로그인할 때 쓰는 계정에 더해, 휴대폰 인증 앱에 뜨는 6자리 숫자를 한 번 더 확인해요. 누가 내 로그인 계정에 들어가도 이 사이트의 글과 계정을 지킬 수 있어요.</p>
      {required ? (
        <div className="banner"><Icon name="lock" /><span>{GRADE_NAME[u.grade]}는 꼭 설정해야 해요. 설정 전에는 관리 기능을 쓸 수 없어요.</span></div>
      ) : (
        <div className={`banner${st === "overdue" ? " warn" : ""}`}><span>{st === "overdue" ? "기한이 지났어요. 지금 설정하면 새 글과 댓글 쓰기가 다시 열리고 가려진 글도 바로 보여요." : `${kstDate(u.otpDue + "T00:00:00+09:00")}까지 설정해 주세요. 기한이 지나면 새 글과 댓글을 쓸 수 없고, 쓴 글이 다른 사람에게 가려져요.`}</span></div>
      )}
      <ol className="steps">
        <li><b>인증 앱 설치</b><span className="hint">Google Authenticator, Microsoft Authenticator, 1Password처럼 6자리 숫자를 만드는 앱이면 돼요.</span></li>
        <li><b>QR 코드 찍기</b>
          <div className="qr-row">
            <div className="qr" role="img" aria-label="인증 앱에 등록할 QR 코드" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <div className="qr-side"><span className="hint">QR을 찍을 수 없으면 이 키를 앱에 직접 넣어요.</span><code className="secret">{key}</code></div>
          </div>
        </li>
        <li><b>앱에 뜬 6자리 숫자 넣기</b><OtpSetupForm next={next} /></li>
      </ol>
      {!required && <div className="actions" style={{ justifyContent: "flex-start" }}><Link className="btn quiet" href={next}>나중에 하기</Link></div>}
    </div>
  );
}
