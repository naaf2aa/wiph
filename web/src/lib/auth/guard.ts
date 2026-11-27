import "server-only";
import { NextResponse } from "next/server";
import { requireStaff, sameOrigin } from "./session";

/** 관리 API 공통 관문: 우리 사이트에서 온 요청 + 관리자·운영진 + OTP 확인된 세션 */
export async function adminGuard(opts: { write?: boolean; adminOnly?: boolean } = { write: true }) {
  if (opts.write !== false && !(await sameOrigin())) return { err: NextResponse.json({ error: "잘못된 요청이에요." }, { status: 403 }) };
  const c = await requireStaff();
  if (!c) return { err: NextResponse.json({ error: "관리자 로그인과 OTP 확인이 필요해요." }, { status: 401 }) };
  if (opts.adminOnly && c.user.grade !== "admin") return { err: NextResponse.json({ error: "관리자만 할 수 있어요." }, { status: 403 }) };
  return { c };
}

export const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
