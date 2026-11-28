import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { getSettings, saveSettings } from "@/lib/settings";
import { getT } from "@/i18n/server";

// 사이트 설정 저장(관리자만). 지금은 새내기 자동 승급 규칙.
export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { promote?: { on?: boolean; days?: number; comments?: number }; telemetry?: boolean; updateCheck?: boolean };
  if ((typeof b.telemetry === "boolean" || typeof b.updateCheck === "boolean") && !b.promote) {
    const s = await getSettings();
    await saveSettings({ ...s, ...(typeof b.telemetry === "boolean" ? { telemetry: b.telemetry } : {}), ...(typeof b.updateCheck === "boolean" ? { updateCheck: b.updateCheck } : {}) });
    return NextResponse.json({ ok: true });
  }
  const days = Math.round(Number(b.promote?.days)), comments = Math.round(Number(b.promote?.comments));
  if (!(days >= 0 && days <= 365)) return bad(t("apiAdminSettings.setThePeriodTo"));
  if (!(comments >= 1 && comments <= 1000)) return bad(t("apiAdminSettings.setTheCommentCount"));
  const s = await getSettings();
  await saveSettings({ ...s, promote: { on: !!b.promote?.on, days, comments } });
  return NextResponse.json({ ok: true });
}
