import "server-only";
import { NextResponse } from "next/server";
import { requireStaff, sameOrigin } from "./session";
import { getT } from "@/i18n/server";
import type { Keys, Vars } from "@/i18n/core";

/** 관리 API 공통 관문: 우리 사이트에서 온 요청 + 관리자·운영진 + OTP 확인된 세션 */
export async function adminGuard(opts: { write?: boolean; adminOnly?: boolean } = { write: true }) {
  if (opts.write !== false && !(await sameOrigin())) return { err: await fail("err.badRequest", 403) };
  const c = await requireStaff();
  if (!c) return { err: await fail("err.needStaff", 401) };
  if (opts.adminOnly && c.user.grade !== "admin") return { err: await fail("err.adminOnly", 403) };
  return { c };
}

export const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** 사이트 언어로 오류 응답(키는 public 사전 err.*). 새 코드는 bad() 대신 이것을 쓴다 */
export async function fail(key: Keys["public"], status = 400, vars?: Vars) {
  return NextResponse.json({ error: (await getT("public"))(key, vars) }, { status });
}
