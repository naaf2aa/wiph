import { NextResponse } from "next/server";
import { currentUser, sameOrigin } from "@/lib/auth/session";
import { markAllRead } from "@/lib/notify";

// 알림 화면을 열면 모두 읽음으로 바꾼다
export async function POST() {
  if (!(await sameOrigin())) return NextResponse.json({ error: "잘못된 요청이에요." }, { status: 403 });
  const c = await currentUser();
  if (!c) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  await markAllRead(c.user.sub);
  return NextResponse.json({ ok: true });
}
