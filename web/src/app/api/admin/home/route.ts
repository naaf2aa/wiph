import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { cleanBlocks, preset, saveHome } from "@/lib/home";
import { getT } from "@/i18n/server";

// 관리 > 첫 화면 저장(관리자만). action "preset"이면 운영 형태별 처음 배치를 돌려준다(저장하지 않음)
export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { action?: string; kind?: string; mode?: string; blocks?: unknown };
  if (b.action === "preset") return NextResponse.json({ blocks: await preset(b.kind === "mixed" ? "mixed" : "community") });
  const mode = b.mode === "blocks" ? "blocks" : "blog";
  const blocks = cleanBlocks(b.blocks);
  if (mode === "blocks" && !blocks.length) return bad(t("apiAdminHome.addAtLeastOne"));
  await saveHome({ mode, blocks });
  return NextResponse.json({ ok: true, blocks });
}
