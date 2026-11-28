import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { cleanClient, saveAds, SLOT_RE, type AdSlots } from "@/lib/ads";
import { getT } from "@/i18n/server";

// 광고(애드센스) 설정 저장(관리자만)
export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { client?: string; on?: boolean; auto?: boolean; slots?: Record<string, string> };
  const raw = String(b.client ?? "").trim();
  const client = raw ? cleanClient(raw) : undefined;
  if (raw && !client) return bad(t("apiAdminAds.thePublisherIdIs"));
  if (b.on && !client) return bad(t("apiAdminAds.enterThePublisherId"));
  const slots: AdSlots = {};
  for (const k of ["mid", "end", "board"] as const) {
    const v = String(b.slots?.[k] ?? "").trim();
    if (!v) continue;
    if (!SLOT_RE.test(v)) return bad(t("apiAdminAds.enterOnlyDigits6"));
    slots[k] = v;
  }
  await saveAds({ ...(client ? { client } : {}), on: !!b.on && !!client, auto: !!b.auto, slots });
  return NextResponse.json({ ok: true, client });
}
