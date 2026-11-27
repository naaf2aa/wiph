import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { cleanClient, saveAds, SLOT_RE, type AdSlots } from "@/lib/ads";

// 광고(애드센스) 설정 저장(관리자만)
export async function POST(req: Request) {
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { client?: string; on?: boolean; auto?: boolean; slots?: Record<string, string> };
  const raw = String(b.client ?? "").trim();
  const client = raw ? cleanClient(raw) : undefined;
  if (raw && !client) return bad("게시자 ID는 ca-pub- 다음에 숫자 16자리예요. 애드센스 화면의 계정 정보에서 찾을 수 있어요.");
  if (b.on && !client) return bad("광고를 켜려면 게시자 ID를 먼저 넣어 주세요.");
  const slots: AdSlots = {};
  for (const k of ["mid", "end", "board"] as const) {
    const v = String(b.slots?.[k] ?? "").trim();
    if (!v) continue;
    if (!SLOT_RE.test(v)) return bad("광고 단위 ID는 숫자(6~12자리)만 넣어 주세요. 애드센스 광고 단위 코드의 data-ad-slot 값이에요.");
    slots[k] = v;
  }
  await saveAds({ ...(client ? { client } : {}), on: !!b.on && !!client, auto: !!b.auto, slots });
  return NextResponse.json({ ok: true, client });
}
