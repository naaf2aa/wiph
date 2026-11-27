import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { SITE_URL } from "../aws";
import { getSettings } from "../settings";
import { finishLogin, PROVIDER_NAME, type ProviderId } from "./providers";
import { safeNext } from "./safe-next";
import { createSession } from "./session";
import { maybePromote, OTP_REQUIRED, upsertFromLogin } from "./users";

const to = (path: string) => NextResponse.redirect(new URL(path, SITE_URL));
const fail = (msg: string) => to("/login?error=" + encodeURIComponent(msg));

/** 로그인 수단별 콜백(/api/auth/callback/<수단>)의 공통 처리 */
export async function handleCallback(p: ProviderId, req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const jar = await cookies();
  const expected = jar.get("dv_oauth")?.value;
  jar.delete({ name: "dv_oauth", path: "/api/auth" });
  if (sp.get("error")) return fail(`${PROVIDER_NAME[p]} 로그인을 취소했어요.`);
  const code = sp.get("code"), state = sp.get("state");
  if (!code || !state || !expected || expected !== state) return fail("로그인 요청이 맞지 않아요. 다시 시도해 주세요.");
  try {
    const id = await finishLogin(p, code, state);
    const user = await upsertFromLogin(id.sub, id.email);
    if (user.block === "forever" || (user.blockUntil && Date.parse(user.blockUntil) > Date.now())) {
      return fail(user.block === "forever" ? "이용이 영구 정지된 계정이에요." : "이용이 일시 정지된 계정이에요. 정지가 끝난 뒤 다시 로그인해 주세요.");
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
    return fail(e instanceof Error ? e.message : "로그인하지 못했어요.");
  }
}
