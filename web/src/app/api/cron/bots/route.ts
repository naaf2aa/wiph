import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runBots } from "@/lib/bots";

// 30분마다 EventBridge Scheduler가 부른다(AI 회원 댓글). 예약 작업 열쇠(CRON_KEY)가 맞아야 한다.
export async function POST(req: Request) {
  const want = Buffer.from(process.env.CRON_KEY ?? "");
  const got = Buffer.from(req.headers.get("x-cron-key") ?? "");
  if (!want.length || want.length !== got.length || !timingSafeEqual(want, got)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const r = await runBots();
  if (r.posted || r.queued) console.log("bots", JSON.stringify(r));
  return NextResponse.json({ ok: true, ...r });
}
