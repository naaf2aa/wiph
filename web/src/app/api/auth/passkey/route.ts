import { NextResponse } from "next/server";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { bad, fail } from "@/lib/auth/guard";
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
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const b = (await req.json().catch(() => ({}))) as Body;
  const next = safeNext(b.next);

  if (b.action === "join-options") {
    if (await currentUser()) return fail("err.alreadyIn");
    if (!b.agree) return fail("err.mustAgree");
    const nick = String(b.nick ?? "").trim();
    const admin = !!b.setupCode;
    if (admin && !(await setupCodeOk(String(b.setupCode)))) return fail("err.setupCodeBad");
    const p = await nickAvailable(nick, admin);
    if (p) return bad(p);
    return NextResponse.json(await registrationOptions({ nick, extra: admin ? { setupCode: String(b.setupCode) } : {} }));
  }
  if (b.action === "add-options") {
    const c = await currentUser(); if (!c) return fail("err.needLogin", 401);
    return NextResponse.json(await registrationOptions({ user: c.user, nick: c.user.nick ?? c.user.sub }));
  }
  if (b.action === "register") {
    const r = await verifyRegistration(b.response as RegistrationResponseJSON, String(b.name ?? ""));
    if ("error" in r) return bad(r.error);
    if (!r.isNew) {
      const c = await currentUser();
      if (!c || c.user.sub !== r.sub) return fail("err.needLogin", 401);
      await updateUser(c.user.sub, { passkey: true });
      const recovery = c.user.recovery?.length ? undefined : await newRecoveryCodes(c.user.sub);
      return NextResponse.json({ ok: true, recovery });
    }
    // 새 회원. 설치 코드로 시작했으면 다시 확인하고 코드를 닫은 사람만 관리자
    let grade: User["grade"] = "new";
    if (r.extra.setupCode) {
      if (!(await setupCodeOk(String(r.extra.setupCode))) || !(await claimSetup(r.sub))) return fail("err.setupCodeUsed");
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
    if (blocked(r.user)) return fail(r.user.block === "forever" ? "err.blockedForever" : "err.blockedTemp");
    if (await maybePromote(r.user, (await getSettings()).promote).catch(() => false)) r.user.grade = "member";
    await createSession(r.user, true);
    return NextResponse.json({ ok: true, next });
  }
  if (b.action === "recover") {
    const r = await redeemRecovery(String(b.nick ?? ""), String(b.code ?? ""));
    if ("error" in r) return bad(r.error);
    if (blocked(r.user)) return fail("err.blocked");
    await createSession(r.user, true);
    return NextResponse.json({ ok: true, next: "/me?passkey=add#passkeys" });
  }
  if (b.action === "remove") {
    const c = await currentUser(); if (!c) return fail("err.needLogin", 401);
    const all = await listPasskeys(c.user.sub);
    // 마지막 패스키는 다른 로그인 수단(OTP를 쓰는 소셜 계정)이 없으면 지우지 않는다
    if (all.length === 1 && c.user.sub.startsWith("pk:")) return fail("err.lastPasskey");
    return (await removePasskey(c.user.sub, String(b.id ?? ""))) ? NextResponse.json({ ok: true }) : fail("err.passkeyNotFound", 404);
  }
  return fail("err.unknownAction");
}
