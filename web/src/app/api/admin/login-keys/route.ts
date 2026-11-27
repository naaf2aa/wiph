import { NextResponse } from "next/server";
import { adminGuard, bad } from "@/lib/auth/guard";
import { loginKeyState, PROVIDERS, saveLoginKey, type ProviderId } from "@/lib/auth/providers";

// 관리 > 로그인: Google·카카오·네이버 로그인 앱 키 저장(관리자만). 시크릿은 KMS로 암호화해 두고 화면에 다시 보여 주지 않는다
const ID_RE: Record<ProviderId, RegExp> = {
  google: /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/,
  kakao: /^[a-f0-9]{32}$/,
  naver: /^[A-Za-z0-9_-]{10,40}$/,
};
const ID_HINT: Record<ProviderId, string> = {
  google: "Google 클라이언트 ID는 숫자-영문.apps.googleusercontent.com 모양이에요.",
  kakao: "카카오는 REST API 키(영문·숫자 32자)를 넣어요. JavaScript 키나 네이티브 앱 키가 아니에요.",
  naver: "네이버 Client ID를 확인해 주세요.",
};

export async function GET() {
  const g = await adminGuard({ write: false, adminOnly: true }); if (g.err) return g.err;
  return NextResponse.json(await loginKeyState());
}

export async function POST(req: Request) {
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { provider?: string; clientId?: string; secret?: string; remove?: boolean };
  const p = b.provider as ProviderId;
  if (!PROVIDERS.includes(p)) return bad("로그인 수단을 골라 주세요.");
  const st = (await loginKeyState())[p];
  if (st.source === "env") return bad("이 로그인은 설치 설정(Terraform)으로 켜져 있어서 여기서 바꿀 수 없어요.");
  if (b.remove) { await saveLoginKey(p, null); return NextResponse.json(await loginKeyState()); }
  const clientId = String(b.clientId ?? "").trim(), secret = String(b.secret ?? "").trim();
  if (!ID_RE[p].test(clientId)) return bad(ID_HINT[p]);
  if (secret && (secret.length < 8 || secret.length > 200 || /\s/.test(secret))) return bad("시크릿 모양이 맞지 않아요. 앞뒤 공백 없이 그대로 붙여 넣어 주세요.");
  if (!secret && !st.on) return bad("시크릿(보안 비밀번호)을 넣어 주세요.");
  try { await saveLoginKey(p, clientId, secret || undefined); } catch (e) { return bad((e as Error).message); }
  return NextResponse.json(await loginKeyState());
}
