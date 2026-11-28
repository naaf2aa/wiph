import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { SITE_URL } from "../aws";
import { getSettings } from "../settings";
import { finishLogin, type ProviderId } from "./providers";
import { getT } from "@/i18n/server";
import { safeNext } from "./safe-next";
import { createSession } from "./session";
import { maybePromote, OTP_REQUIRED, upsertFromLogin } from "./users";

const to = (path: string) => NextResponse.redirect(new URL(path, SITE_URL));
const fail = (msg: string) => to("/login?error=" + encodeURIComponent(msg));

/** 로그인 수단별 콜백(/api/auth/callback/<수단>)의 공통 처리 */
export async function handleCallback(p: ProviderId, req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const t = await getT("public");
  const jar = await cookies();
  const expected = jar.get("dv_oauth")?.value;
  jar.delete({ name: "dv_oauth", path: "/api/auth" });
  if (sp.get("error")) return fail(t("err.loginCancelled", { provider: t(`provider.${p}`) }));
  const code = sp.get("code"), state = sp.get("state");
  if (!code || !state || !expected || expected !== state) return fail(t("err.loginMismatch"));
  try {
    const id = await finishLogin(p, code, state);
    const user = await upsertFromLogin(id.sub, id.email);
    if (user.block === "forever" || (user.blockUntil && Date.parse(user.blockUntil) > Date.now())) {
      return fail(user.block === "forever" ? t("err.blockedForever") : t("err.blockedTempRetry"));
    }
    if (await maybePromote(user, (await getSettings()).promote).catch(() => false)) user.grade = "member";
    const stage = await createSession(user);
    const next = safeNext(id.next);
    if (stage === "nick") return to(`/welcome?next=${encodeURIComponent(next)}`);
    if (stage === "otp") return to(`/otp/verify?next=${encodeURIComponent(next)}`);
    if (OTP_REQUIRED(user.grade) && !user.otp) return to(`/otp/setup?next=${encodeURIComponent(next)}`);
    return to(next);
  } catch (e) {
    console.error(`${p} callback`, e);
    return fail(e instanceof Error ? e.message : t("err.loginFail"));
  }
}
