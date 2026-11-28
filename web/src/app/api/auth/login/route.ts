import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { SITE_URL } from "@/lib/aws";
import { isProvider, startLogin } from "@/lib/auth/providers";
import { safeNext } from "@/lib/auth/safe-next";
import { getT } from "@/i18n/server";

// 로그인 시작(?provider=google|kakao|naver, 없으면 google). 상태값을 이 브라우저 쿠키에도 넣어, 다른 사람이 만든 로그인 응답을 받아들이지 않게 한다.
export async function GET(req: NextRequest) {
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  const raw = req.nextUrl.searchParams.get("provider");
  const provider = isProvider(raw) ? raw : "google";
  try {
    const { url, state } = await startLogin(provider, next);
    (await cookies()).set("dv_oauth", state, { httpOnly: true, secure: SITE_URL.startsWith("https://"), sameSite: "lax", path: "/api/auth", maxAge: 600 });
    return NextResponse.redirect(url);
  } catch (e) {
    return NextResponse.redirect(new URL("/login?error=" + encodeURIComponent(e instanceof Error ? e.message : (await getT("public"))("err.loginStartFail")), SITE_URL));
  }
}
