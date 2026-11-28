import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { loginKeyState, PROVIDERS, saveLoginKey, type ProviderId } from "@/lib/auth/providers";
import { getT } from "@/i18n/server";

// 관리 > 로그인: Google·카카오·네이버 로그인 앱 키 저장(관리자만). 시크릿은 KMS로 암호화해 두고 화면에 다시 보여 주지 않는다
const ID_RE: Record<ProviderId, RegExp> = {
  google: /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/,
  kakao: /^[a-f0-9]{32}$/,
  naver: /^[A-Za-z0-9_-]{10,40}$/,
};

export async function GET() {
  const g = await adminGuard({ write: false, adminOnly: true }); if (g.err) return g.err;
  return NextResponse.json(await loginKeyState());
}

export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { provider?: string; clientId?: string; secret?: string; remove?: boolean };
  const p = b.provider as ProviderId;
  if (!PROVIDERS.includes(p)) return bad(t("apiAdminLoginKeys.chooseALoginMethod"));
  const st = (await loginKeyState())[p];
  if (st.source === "env") return bad(t("apiAdminLoginKeys.thisLoginIsTurned"));
  if (b.remove) { await saveLoginKey(p, null); return NextResponse.json(await loginKeyState()); }
  const clientId = String(b.clientId ?? "").trim(), secret = String(b.secret ?? "").trim();
  if (!ID_RE[p].test(clientId)) return bad(t(`loginKeys.idHint.${p}`));
  if (secret && (secret.length < 8 || secret.length > 200 || /\s/.test(secret))) return bad(t("apiAdminLoginKeys.theSecretDoesntLook"));
  if (!secret && !st.on) return bad(t("apiAdminLoginKeys.enterTheSecret"));
  try { await saveLoginKey(p, clientId, secret || undefined); } catch (e) { return bad((e as Error).message); }
  return NextResponse.json(await loginKeyState());
}
