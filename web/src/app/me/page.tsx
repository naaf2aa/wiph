import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton, RenameForm, WithdrawForm } from "@/components/AuthForms";
import { currentUser } from "@/lib/auth/session";
import { daysLeft, GRADE_NAME, otpState, renameAvailableAt } from "@/lib/auth/users";
import { kstDate } from "@/lib/sun";
import { AiSettings } from "@/components/admin/AiSettings";
import { DevicePush } from "@/components/Follow";
import { DmToggle } from "@/components/DmToggle";
import { AI_PROVIDERS, resolveAi } from "@/lib/ai";
import { PasskeyManager } from "@/components/Passkey";
import { listPasskeys, rpID } from "@/lib/auth/passkey";

export const metadata: Metadata = { title: "내 정보", robots: { index: false } };

export default async function MePage({ searchParams }: PageProps<"/me">) {
  const sp = await searchParams;
  const c = await currentUser();
  if (!c) redirect(`/login?next=${encodeURIComponent("/me")}`);
  const u = c.user;
  const st = otpState(u);
  const renameAt = renameAvailableAt(u);
  const renameBlocked = renameAt ? `${kstDate(renameAt)}부터 다시 바꿀 수 있어요.` : undefined;
  const otpLabel = st === "on" ? "설정함" : st === "required" ? "필수 · 아직 안 함" : st === "grace" ? `${daysLeft(u.otpDue)}일 남음` : "기한 지남";
  const ai = await resolveAi(u.sub, u.grade).catch(() => null);
  const own = ai && !ai.cfg.shared ? ai.cfg : null;
  const keys = (await listPasskeys(u.sub).catch(() => [])).map((k) => ({ id: k.id, name: k.name, createdAt: k.createdAt, usedAt: k.usedAt, here: k.rpID === rpID() }));
  return (
    <div className="admin me">
      <h1>내 정보</h1>
      {sp.recovery && <div className="banner warn"><span>복구 코드 하나를 썼어요. 휴대폰을 잃어버렸다면 관리자에게 OTP 초기화를 요청한 뒤 다시 설정해 주세요.</span></div>}
      <div className="me-card">
        <div className="c-av big">{u.nick?.[0]}</div>
        <div><b>{u.nick}</b> <span className={`grade${u.grade === "admin" ? " admin" : ""}`}>{GRADE_NAME[u.grade]}</span>
          <span className="hint">{u.email ? `${u.email} · ` : ""}{kstDate(u.joined)} 가입{u.email ? " · 이메일은 나에게만 보여요" : ""}</span></div>
      </div>

      <section className="admin-box">
      <h2 id="dm">쪽지</h2>
      <div className="sec-row"><span className="hint">회원끼리 주고받는 1:1 쪽지예요.</span><Link className="btn" href="/messages">쪽지함 열기</Link></div>
      <DmToggle off={!!(u as { dmOff?: boolean }).dmOff} />
      </section>

      <section className="admin-box">
      <h2>읽기 목록</h2>
      <div className="sec-row"><span className="hint">나중에 읽으려고 저장한 글이에요. 글 아래 &ldquo;저장&rdquo;을 누르면 들어가요.</span><Link className="btn" href="/me/saved">읽기 목록 열기</Link></div>
      </section>

      <section className="admin-box">
      <h2>알림</h2>
      <p className="hint">사이트 안 알림(종 모양)은 늘 쌓여요. 아래는 이 기기·이 브라우저로 바로 오는 알림이에요.</p>
      <DevicePush />
      </section>

      <section className="admin-box">
      <h2 id="passkeys">패스키</h2>
      <PasskeyManager keys={keys} prompt={sp.passkey === "add"} />
      </section>

      {!u.sub.startsWith("pk:") && <section className="admin-box">
      <h2>보안 (OTP)</h2>
      <div className="sec-row">
        <span className={`state${st === "overdue" || st === "required" ? " blocked" : ""}`}>{otpLabel}</span>
        {st !== "on" && <Link className="btn solid" href="/otp/setup?next=/me">지금 설정</Link>}
      </div>
      </section>}

      <section className="admin-box">
      <h2>닉네임 바꾸기</h2>
      <RenameForm current={u.nick ?? ""} disabledReason={renameBlocked} />
      </section>

      <section className="admin-box">
      <h2 id="ai">AI 연결</h2>
      {ai?.cfg.shared && <p className="hint">지금은 사이트 공용 키({AI_PROVIDERS[ai.cfg.provider].name})를 쓰고 있어요. 내 키를 넣으면 그쪽을 먼저 써요.</p>}
      <AiSettings providers={AI_PROVIDERS} current={own} />
      </section>

      <div className="actions" style={{ justifyContent: "flex-start", marginTop: 28 }}><LogoutButton /></div>

      <section className="admin-box">
      <h2>회원 탈퇴</h2>
      {u.grade === "admin" ? <p className="lead">관리자 계정은 탈퇴할 수 없어요.</p> : (
        <>
          <ul className="lead withdraw-list">
            <li>닉네임, 이메일은 바로 보이지 않게 되고 30일 뒤 완전히 지워요.</li>
            <li>쓴 글과 댓글은 지워지지 않고 작성자가 &ldquo;탈퇴한 회원&rdquo;으로 바뀌어요. 지우고 싶은 글은 탈퇴 전에 직접 지워 주세요.</li>
          </ul>
          <WithdrawForm nick={u.nick ?? ""} />
        </>
      )}
      </section>
    </div>
  );
}
