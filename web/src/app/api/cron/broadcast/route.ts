import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runBroadcast } from "@/lib/broadcast";

// 5분마다 EventBridge Scheduler가 부른다(새 글 웹 푸시·이메일). 예약 작업 열쇠(CRON_KEY)가 맞아야 한다.
export async function POST(req: Request) {
  const want = Buffer.from(process.env.CRON_KEY ?? "");
  const got = Buffer.from(req.headers.get("x-cron-key") ?? "");
  if (!want.length || want.length !== got.length || !timingSafeEqual(want, got)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const r = await runBroadcast();
  if (r.queued || r.push || r.mail) console.log("broadcast", JSON.stringify(r));
  return NextResponse.json({ ok: true, ...r });
}
