import { NextResponse } from "next/server";
import { destroySession, sameOrigin } from "@/lib/auth/session";

export async function POST() {
  if (!(await sameOrigin())) return NextResponse.json({ error: "잘못된 요청이에요." }, { status: 403 });
  await destroySession();
  return NextResponse.json({ ok: true });
}
