import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton, RenameForm, WithdrawForm } from "@/components/AuthForms";
import { currentUser } from "@/lib/auth/session";
import { daysLeft, otpState, renameAvailableAt } from "@/lib/auth/users";
import { AiSettings } from "@/components/admin/AiSettings";
import { DevicePush } from "@/components/Follow";
import { DmToggle } from "@/components/DmToggle";
import { AI_PROVIDERS, resolveAi } from "@/lib/ai";
import { PasskeyManager } from "@/components/Passkey";
import { listPasskeys, rpID } from "@/lib/auth/passkey";
import { fmtYmd } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import { getT } from "@/i18n/server";


export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT("public"))("me.title"), robots: { index: false } };
}

export default async function MePage({ searchParams }: PageProps<"/me">) {
  const tp = await getT("public");
  const z = await getZone();
  const sp = await searchParams;
  const c = await currentUser();
  if (!c) redirect(`/login?next=${encodeURIComponent("/me")}`);
  const u = c.user;
  const st = otpState(u);
  const renameAt = renameAvailableAt(u);
  const renameBlocked = renameAt ? tp("me.renameFrom", { date: fmtYmd(renameAt, z) }) : undefined;
  const otpLabel = st === "on" ? tp("me.otp.on") : st === "required" ? tp("me.otp.required") : st === "grace" ? tp("me.otp.left", { n: daysLeft(u.otpDue) }) : tp("me.otp.overdue");
  const ai = await resolveAi(u.sub, u.grade).catch(() => null);
  const own = ai && !ai.cfg.shared ? ai.cfg : null;
  const keys = (await listPasskeys(u.sub).catch(() => [])).map((k) => ({ id: k.id, name: k.name, createdAt: k.createdAt, usedAt: k.usedAt, here: k.rpID === rpID() }));
  return (
    <div className="admin me">
      <h1>{tp("me.title")}</h1>
      {sp.recovery && <div className="banner warn"><span>{tp("me.usedRecovery")}</span></div>}
      <div className="me-card">
        <div className="c-av big">{u.nick?.[0]}</div>
        <div><b>{u.nick}</b> <span className={`grade${u.grade === "admin" ? " admin" : ""}`}>{tp(`grade.${u.grade}`)}</span>
          <span className="hint">{u.email ? `${u.email} · ` : ""}{tp("me.joined", { date: fmtYmd(u.joined, z) })}{u.email ? ` · ${tp("me.emailPrivate")}` : ""}</span></div>
      </div>

      <section className="admin-box">
      <h2 id="dm">{tp("me.dm.title")}</h2>
      <div className="sec-row"><span className="hint">{tp("me.dm.hint")}</span><Link className="btn" href="/messages">{tp("me.dm.open")}</Link></div>
      <DmToggle off={!!(u as { dmOff?: boolean }).dmOff} />
      </section>

      <section className="admin-box">
      <h2>{tp("me.saved.title")}</h2>
      <div className="sec-row"><span className="hint">{tp("me.saved.hint")}</span><Link className="btn" href="/me/saved">{tp("me.saved.open")}</Link></div>
      </section>

      <section className="admin-box">
      <h2>{tp("notif.title")}</h2>
      <p className="hint">{tp("me.pushHint")}</p>
      <DevicePush />
      </section>

      <section className="admin-box">
      <h2 id="passkeys">{tp("me.passkeys")}</h2>
      <PasskeyManager keys={keys} prompt={sp.passkey === "add"} />
      </section>

      {!u.sub.startsWith("pk:") && <section className="admin-box">
      <h2>{tp("me.otp.title")}</h2>
      <div className="sec-row">
        <span className={`state${st === "overdue" || st === "required" ? " blocked" : ""}`}>{otpLabel}</span>
        {st !== "on" && <Link className="btn solid" href="/otp/setup?next=/me">{tp("otpBanner.setup")}</Link>}
      </div>
      </section>}

      <section className="admin-box">
      <h2>{tp("me.rename")}</h2>
      <RenameForm current={u.nick ?? ""} disabledReason={renameBlocked} />
      </section>

      <section className="admin-box">
      <h2 id="ai">{tp("me.ai.title")}</h2>
      {ai?.cfg.shared && <p className="hint">{tp("me.ai.shared", { provider: AI_PROVIDERS[ai.cfg.provider].name })}</p>}
      <AiSettings providers={AI_PROVIDERS} current={own} />
      </section>

      <div className="actions" style={{ justifyContent: "flex-start", marginTop: 28 }}><LogoutButton /></div>

      <section className="admin-box">
      <h2>{tp("me.withdraw.title")}</h2>
      {u.grade === "admin" ? <p className="lead">{tp("err.adminNoWithdraw")}</p> : (
        <>
          <ul className="lead withdraw-list">
            <li>{tp("me.withdraw.p1")}</li>
            <li>{tp("me.withdraw.p2")}</li>
          </ul>
          <WithdrawForm nick={u.nick ?? ""} />
        </>
      )}
      </section>
    </div>
  );
}
