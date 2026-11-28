import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { OtpSetupForm } from "@/components/AuthForms";
import { Icon } from "@/components/Icon";
import { pendingSetup } from "@/lib/auth/otp";
import { safeNext } from "@/lib/auth/safe-next";
import { currentUser } from "@/lib/auth/session";
import { OTP_REQUIRED, otpState } from "@/lib/auth/users";
import { fmtYmd, fromLocalInput } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("public"))("otpSetup.title"), robots: { index: false } };
}

export default async function OtpSetupPage({ searchParams }: PageProps<"/otp/setup">) {
  const tp = await getT("public");
  const z = await getZone();
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/me");
  const c = await currentUser();
  if (!c) redirect(`/login?next=${encodeURIComponent("/otp/setup")}`);
  const u = c.user;
  const st = otpState(u);
  if (st === "on") {
    return (
      <div className="admin otp">
        <h1>{tp("otpSetup.title")}</h1>
        <div className="banner"><Icon name="lock" /><span>{tp("otpSetup.already")}</span></div>
        <Link className="btn quiet" href="/me">{tp("otpSetup.toMe")}</Link>
      </div>
    );
  }
  const { qrSvg, key } = await pendingSetup(u);
  const required = OTP_REQUIRED(u.grade);
  return (
    <div className="admin otp">
      <h1>{tp("otpSetup.title")}</h1>
      <p className="lead">{tp("otpSetup.lead")}</p>
      {required ? (
        <div className="banner"><Icon name="lock" /><span>{tp("otpSetup.required", { grade: tp(`grade.${u.grade}`) })}</span></div>
      ) : (
        <div className={`banner${st === "overdue" ? " warn" : ""}`}><span>{st === "overdue" ? tp("otpSetup.overdue") : tp("otpSetup.until", { date: fmtYmd(fromLocalInput(z, u.otpDue) ?? u.otpDue, z) })}</span></div>
      )}
      <ol className="steps">
        <li><b>{tp("otpSetup.step1")}</b><span className="hint">{tp("otpSetup.step1Hint")}</span></li>
        <li><b>{tp("otpSetup.step2")}</b>
          <div className="qr-row">
            <div className="qr" role="img" aria-label={tp("otpSetup.qrLabel")} dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <div className="qr-side"><span className="hint">{tp("otpSetup.keyHint")}</span><code className="secret">{key}</code></div>
          </div>
        </li>
        <li><b>{tp("otpSetup.step3")}</b><OtpSetupForm next={next} /></li>
      </ol>
      {!required && <div className="actions" style={{ justifyContent: "flex-start" }}><Link className="btn quiet" href={next}>{tp("otpSetup.later")}</Link></div>}
    </div>
  );
}
