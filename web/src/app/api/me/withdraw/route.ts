import { NextResponse } from "next/server";
import { currentUser, destroySession, sameOrigin } from "@/lib/auth/session";
import { withdraw } from "@/lib/auth/users";
import { forgetAi } from "@/lib/ai";
import { fail } from "@/lib/auth/guard";

// 회원 탈퇴: 닉네임을 그대로 다시 써야 진행한다. 관리자는 탈퇴할 수 없다.
export async function POST(req: Request) {
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  const c = await currentUser();
  if (!c) return fail("err.needLogin", 401);
  if (c.user.grade === "admin") return fail("err.adminNoWithdraw", 400);
  const { nick } = (await req.json().catch(() => ({}))) as { nick?: string };
  if (String(nick ?? "").trim() !== c.user.nick) return fail("err.nickMismatch", 400);
  await withdraw(c.user);
  await forgetAi(c.user.sub).catch(() => {}); // 넣어 둔 API 키는 바로 지운다
  await destroySession();
  return NextResponse.json({ ok: true });
}
