import { NextResponse } from "next/server";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { bad } from "@/lib/auth/guard";
import { authenticationOptions, listPasskeys, newRecoveryCodes, registrationOptions, removePasskey, redeemRecovery, verifyAuthentication, verifyRegistration } from "@/lib/auth/passkey";
import { safeNext } from "@/lib/auth/safe-next";
import { createSession, currentUser, sameOrigin } from "@/lib/auth/session";
import { claimSetup, setupCodeOk } from "@/lib/auth/setup-code";
import { createPasskeyUser, maybePromote, nickAvailable, updateUser, type User } from "@/lib/auth/users";
import { getSettings } from "@/lib/settings";

/* 패스키 가입·로그인·추가·지우기, 복구 코드로 들어오기.
   join-options → (브라우저가 패스키 만듦) → register / login-options → login / add-options → register / recover / remove */
type Body = { action?: string; nick?: string; agree?: boolean; setupCode?: string; response?: unknown; name?: string; next?: string; code?: string; id?: string };
const blocked = (u: User) => u.block === "forever" || (!!u.blockUntil && Date.parse(u.blockUntil) > Date.now());

export async function POST(req: Request) {
  if (!(await sameOrigin())) return bad("잘못된 요청이에요.", 403);
  const b = (await req.json().catch(() => ({}))) as Body;
  const next = safeNext(b.next);

  if (b.action === "join-options") {
    if (await currentUser()) return bad("이미 로그인했어요.");
    if (!b.agree) return bad("이용 규칙과 개인정보처리방침에 동의해 주세요.");
    const nick = String(b.nick ?? "").trim();
    const admin = !!b.setupCode;
    if (admin && !(await setupCodeOk(String(b.setupCode)))) return bad("설치 코드가 맞지 않거나 이미 쓴 코드예요.");
    const p = await nickAvailable(nick, admin);
    if (p) return bad(p);
    return NextResponse.json(await registrationOptions({ nick, extra: admin ? { setupCode: String(b.setupCode) } : {} }));
  }
  if (b.action === "add-options") {
    const c = await currentUser(); if (!c) return bad("로그인이 필요해요.", 401);
    return NextResponse.json(await registrationOptions({ user: c.user, nick: c.user.nick ?? c.user.sub }));
  }
  if (b.action === "register") {
    const r = await verifyRegistration(b.response as RegistrationResponseJSON, String(b.name ?? ""));
    if ("error" in r) return bad(r.error);
    if (!r.isNew) {
      const c = await currentUser();
      if (!c || c.user.sub !== r.sub) return bad("로그인이 필요해요.", 401);
      await updateUser(c.user.sub, { passkey: true });
      const recovery = c.user.recovery?.length ? undefined : await newRecoveryCodes(c.user.sub);
      return NextResponse.json({ ok: true, recovery });
    }
    // 새 회원. 설치 코드로 시작했으면 다시 확인하고 코드를 닫은 사람만 관리자
    let grade: User["grade"] = "new";
    if (r.extra.setupCode) {
      if (!(await setupCodeOk(String(r.extra.setupCode))) || !(await claimSetup(r.sub))) return bad("설치 코드가 이미 쓰였어요. 처음부터 다시 해 주세요.");
      grade = "admin";
    }
    const u = await createPasskeyUser(r.sub, r.nick, grade);
    if (typeof u === "string") return bad(u);
    const recovery = await newRecoveryCodes(u.sub);
    await createSession(u, true);
    return NextResponse.json({ ok: true, recovery, next: grade === "admin" ? "/admin/setup" : next });
  }
  if (b.action === "login-options") return NextResponse.json(await authenticationOptions());
  if (b.action === "login") {
    const r = await verifyAuthentication(b.response as AuthenticationResponseJSON);
    if ("error" in r) return bad(r.error);
    if (blocked(r.user)) return bad(r.user.block === "forever" ? "이용이 영구 정지된 계정이에요." : "이용이 일시 정지된 계정이에요.");
    if (await maybePromote(r.user, (await getSettings()).promote).catch(() => false)) r.user.grade = "member";
    await createSession(r.user, true);
    return NextResponse.json({ ok: true, next });
  }
  if (b.action === "recover") {
    const r = await redeemRecovery(String(b.nick ?? ""), String(b.code ?? ""));
    if ("error" in r) return bad(r.error);
    if (blocked(r.user)) return bad("이용이 정지된 계정이에요.");
    await createSession(r.user, true);
    return NextResponse.json({ ok: true, next: "/me?passkey=add#passkeys" });
  }
  if (b.action === "remove") {
    const c = await currentUser(); if (!c) return bad("로그인이 필요해요.", 401);
    const all = await listPasskeys(c.user.sub);
    // 마지막 패스키는 다른 로그인 수단(OTP를 쓰는 소셜 계정)이 없으면 지우지 않는다
    if (all.length === 1 && c.user.sub.startsWith("pk:")) return bad("마지막 패스키는 지울 수 없어요. 새 패스키를 먼저 더해 주세요.");
    return (await removePasskey(c.user.sub, String(b.id ?? ""))) ? NextResponse.json({ ok: true }) : bad("패스키를 찾지 못했어요.", 404);
  }
  return bad("알 수 없는 요청이에요.");
}
