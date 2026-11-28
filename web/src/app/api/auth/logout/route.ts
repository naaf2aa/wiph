import { NextResponse } from "next/server";
import { destroySession, sameOrigin } from "@/lib/auth/session";
import { fail } from "@/lib/auth/guard";

export async function POST() {
  if (!(await sameOrigin())) return fail("err.badRequest", 403);
  await destroySession();
  return NextResponse.json({ ok: true });
}
