import { zipSync, strToU8 } from "fflate";
import { adminGuard } from "@/lib/auth/guard";
import { BASIC } from "@/skins/template/samples/basic";
import { README } from "@/skins/template/samples/readme";
import { SIGNAL } from "@/skins/template/samples/signal";
import { getT } from "@/i18n/server";

// 견본 스킨 zip 내려받기(관리자만). 고쳐서 다시 올리는 출발점
const SAMPLES: Record<string, Record<string, string>> = { basic: BASIC, signal: SIGNAL };

export async function GET(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard({ write: false, adminOnly: true }); if (g.err) return g.err;
  const name = new URL(req.url).searchParams.get("name") ?? "basic";
  const files = SAMPLES[name];
  if (!files) return new Response(t("apiAdminTskinsSample.noSuchSample"), { status: 404 });
  const zip = zipSync(Object.fromEntries([...Object.entries(files), ["README.md", README]].map(([k, v]) => [`${name}/${k}`, strToU8(v)])), { level: 6 });
  return new Response(Buffer.from(zip), { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="wiph-skin-${name}.zip"`, "cache-control": "no-store" } });
}
