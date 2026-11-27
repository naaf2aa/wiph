import { NextResponse } from "next/server";
import { currentUser, destroySession, sameOrigin } from "@/lib/auth/session";
import { withdraw } from "@/lib/auth/users";
import { forgetAi } from "@/lib/ai";

// 회원 탈퇴: 닉네임을 그대로 다시 써야 진행한다. 관리자는 탈퇴할 수 없다.
export async function POST(req: Request) {
  if (!(await sameOrigin())) return NextResponse.json({ error: "잘못된 요청이에요." }, { status: 403 });
  const c = await currentUser();
  if (!c) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  if (c.user.grade === "admin") return NextResponse.json({ error: "관리자 계정은 탈퇴할 수 없어요." }, { status: 400 });
  const { nick } = (await req.json().catch(() => ({}))) as { nick?: string };
  if (String(nick ?? "").trim() !== c.user.nick) return NextResponse.json({ error: "닉네임이 맞지 않아요." }, { status: 400 });
  await withdraw(c.user);
  await forgetAi(c.user.sub).catch(() => {}); // 넣어 둔 API 키는 바로 지운다
  await destroySession();
  return NextResponse.json({ ok: true });
}
