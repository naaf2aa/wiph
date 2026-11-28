import { NextResponse } from "next/server";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { markAllRead } from "@/lib/notify";
import { fail } from "@/lib/auth/guard";

// 알림 화면을 열면 모두 읽음으로 바꾼다
export async function POST() {
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  if (!c) return fail("err.needLogin", 401);
  await markAllRead(c.user.sub);
  return NextResponse.json({ ok: true });
}
