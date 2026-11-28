import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { cmpVersion } from "@/changelog";
import { CORE } from "@/core";
import { deployState, infraState, isOneClick, queueUpdate, stackUpdateLink } from "@/lib/deploy";
import { checkUpdates } from "@/lib/updates";
import { getT } from "@/i18n/server";

// 관리 > 업데이트(원클릭 설치만): 지금 상태와 새 버전, 업데이트 시작
export async function GET() {
  const t = await getT("admin");
  const g = await adminGuard({ write: false, adminOnly: true }); if (g.err) return g.err;
  if (!isOneClick()) return bad(t("apiAdminUpdate.thisSiteUpdatesWith"), 404);
  return NextResponse.json({ current: CORE.version, deploy: await deployState() });
}

export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  if (!isOneClick()) return bad(t("apiAdminUpdate.thisSiteUpdatesWith"), 404);
  const b = (await req.json().catch(() => ({}))) as { version?: string };
  const [upd, infra, dep] = await Promise.all([checkUpdates(), infraState(), deployState()]);
  if (!upd || upd.latest !== b.version || cmpVersion(upd.latest, CORE.version) <= 0) return bad(t("apiAdminUpdate.noNewVersionTo"));
  if (dep.state === "queued" || dep.state === "running") { if (dep.startedAt && Date.now() - Date.parse(dep.startedAt) < 20 * 60000) return bad(t("apiAdminUpdate.anUpdateIsAlready")); }
  if ((upd.template ?? 0) > (infra.template ?? 0)) return NextResponse.json({ needStack: true, link: infra.stackId ? stackUpdateLink(infra.stackId, upd.latest) : null }, { status: 409 });
  await queueUpdate(upd.latest);
  return NextResponse.json({ ok: true });
}
