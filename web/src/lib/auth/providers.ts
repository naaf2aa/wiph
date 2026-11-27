import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { DeleteCommand, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, decryptFor, encryptFor, param, SITE_URL, TABLE } from "../aws";
import { bumpContent, memo } from "../content-cache";

/* 로그인 수단: Google(OIDC + PKCE), 카카오(OIDC), 네이버(OAuth 2.0 + 회원 정보 API).
   설치하는 사람이 각 개발자 콘솔에서 앱을 만들고 클라이언트 ID(환경 변수)와 시크릿(SSM)을 넣은 것만 켜진다(docs/install.md).
   상태값은 DynamoDB에 10분 보관하고 브라우저 쿠키와 짝을 맞춘다. 회원 번호(sub)는 Google은 그대로(기존 회원 호환),
   카카오·네이버는 "kakao:<번호>", "naver:<번호>"로 둬서 서로 겹치지 않게 한다. */
export type ProviderId = "google" | "kakao" | "naver";
export type Identity = { sub: string; email: string; next: string };
const b64u = (b: Buffer) => b.toString("base64url");
const redirect = (p: ProviderId) => `${SITE_URL}/api/auth/callback/${p}`;
const SECRET_PARAM: Record<ProviderId, string> = {
  google: process.env.GOOGLE_SECRET_PARAM ?? "",
  kakao: process.env.KAKAO_SECRET_PARAM ?? "",
  naver: process.env.NAVER_SECRET_PARAM ?? "",
};

const ENV_CLIENT: Record<ProviderId, string> = {
  google: process.env.GOOGLE_CLIENT_ID ?? "",
  kakao: process.env.KAKAO_CLIENT_ID ?? "",
  naver: process.env.NAVER_CLIENT_ID ?? "",
};
export const PROVIDERS: ProviderId[] = ["google", "kakao", "naver"];

/* 로그인 앱 키는 두 곳에서 온다.
   - 설치 설정(개발자용 Terraform): 환경 변수의 클라이언트 ID + SSM의 시크릿
   - 관리 > 로그인(원클릭 설치 등): SITE/LOGIN { <수단>: { clientId, secretEnc, at } }, 시크릿은 KMS로 암호화
   설치 설정이 있으면 그것을 쓴다(관리 화면에서는 바꿀 수 없다고 보여 준다). */
type Stored = Partial<Record<ProviderId, { clientId: string; secretEnc: string; at: string }>>;
export type ProviderKey = { clientId: string; source: "env" | "admin"; secret: () => Promise<string> };
const KMS_CTX = "login-keys";
async function stored(): Promise<Stored> {
  if (!TABLE) return {};
  const [v] = await memo("login-keys", async () => {
    const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "LOGIN" } }));
    const { PK: _p, SK: _s, ...rest } = (r.Item ?? {}) as Record<string, unknown>;
    void _p; void _s;
    return [rest as Stored];
  });
  return v ?? {};
}
export async function providerKeys(): Promise<Partial<Record<ProviderId, ProviderKey>>> {
  const db = await stored().catch(() => ({}) as Stored);
  const out: Partial<Record<ProviderId, ProviderKey>> = {};
  for (const p of PROVIDERS) {
    if (ENV_CLIENT[p]) out[p] = { clientId: ENV_CLIENT[p], source: "env", secret: () => param(SECRET_PARAM[p], true) };
    else if (db[p]?.clientId && db[p]?.secretEnc) { const enc = db[p]!.secretEnc; out[p] = { clientId: db[p]!.clientId, source: "admin", secret: () => decryptFor(KMS_CTX, enc) }; }
  }
  return out;
}
/** 관리 > 로그인: 저장(시크릿은 바꿀 때만 넣는다)·지우기 */
export async function saveLoginKey(p: ProviderId, clientId: string | null, secret?: string): Promise<void> {
  const cur = await stored();
  const next: Stored = { ...cur };
  if (clientId === null) delete next[p];
  else {
    const secretEnc = secret ? await encryptFor(KMS_CTX, secret) : cur[p]?.secretEnc;
    if (!secretEnc) throw new Error("시크릿을 넣어 주세요.");
    next[p] = { clientId, secretEnc, at: new Date().toISOString() };
  }
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "LOGIN", ...next } }));
  await bumpContent();
}
export async function loginKeyState(): Promise<Record<ProviderId, { on: boolean; source: "env" | "admin" | null; clientId: string; at?: string }>> {
  const [keys, db] = await Promise.all([providerKeys(), stored()]);
  return Object.fromEntries(PROVIDERS.map((p) => [p, { on: !!keys[p], source: keys[p]?.source ?? null, clientId: keys[p]?.clientId ?? "", at: db[p]?.at }])) as never;
}
export const callbackUrl = (p: ProviderId) => `${SITE_URL}/api/auth/callback/${p}`;
export const PROVIDER_NAME: Record<ProviderId, string> = { google: "Google", kakao: "카카오", naver: "네이버" };
/** 켜진 로그인 수단(키가 있는 것). 하나도 없으면 패스키만 쓴다 */
export async function enabledProviders(): Promise<ProviderId[]> {
  const k = await providerKeys();
  return PROVIDERS.filter((p) => k[p]);
}
export const isProvider = (v: string | null | undefined): v is ProviderId => v === "google" || v === "kakao" || v === "naver";

const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const KAKAO_JWKS = createRemoteJWKSet(new URL("https://kauth.kakao.com/.well-known/jwks.json"));

export async function startLogin(p: ProviderId, next: string): Promise<{ url: string; state: string }> {
  const key = (await providerKeys())[p];
  if (!key) throw new Error("이 로그인 수단은 켜져 있지 않아요.");
  const state = b64u(randomBytes(24)), verifier = b64u(randomBytes(32)), nonce = b64u(randomBytes(16));
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `OAUTH#${state}`, SK: "META", provider: p, verifier, nonce, next, ttl: Math.floor(Date.now() / 1000) + 600 } }));
  const base = { client_id: key.clientId, redirect_uri: redirect(p), response_type: "code", state };
  if (p === "google") {
    const challenge = b64u(createHash("sha256").update(verifier).digest());
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ ...base, scope: "openid email", nonce, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account" })}`, state };
  }
  if (p === "kakao") return { url: `https://kauth.kakao.com/oauth/authorize?${new URLSearchParams({ ...base, scope: "openid", nonce })}`, state };
  return { url: `https://nid.naver.com/oauth2.0/authorize?${new URLSearchParams(base)}`, state };
}

async function token(url: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" }, body: new URLSearchParams(body) });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || j.error) throw new Error("로그인 정보를 받지 못했어요. 다시 시도해 주세요.");
  return j;
}

export async function finishLogin(p: ProviderId, code: string, state: string): Promise<Identity> {
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `OAUTH#${state}`, SK: "META" } }));
  const saved = r.Item;
  if (!saved || saved.ttl < Date.now() / 1000) throw new Error("로그인 시간이 지났어요. 다시 시도해 주세요.");
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `OAUTH#${state}`, SK: "META" } }));
  if ((saved.provider ?? "google") !== p) throw new Error("로그인 요청이 맞지 않아요. 다시 시도해 주세요.");
  const key = (await providerKeys())[p];
  if (!key) throw new Error("이 로그인 수단은 꺼져 있어요.");
  const secret = await key.secret();
  const next = String(saved.next || "/");
  const common = { grant_type: "authorization_code", client_id: key.clientId, client_secret: secret, code };

  if (p === "google") {
    const tok = await token("https://oauth2.googleapis.com/token", { ...common, redirect_uri: redirect(p), code_verifier: saved.verifier });
    if (!tok.id_token) throw new Error("Google 응답에 신원 정보가 없어요.");
    const { payload } = await jwtVerify(String(tok.id_token), GOOGLE_JWKS, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: key.clientId });
    if (payload.nonce !== saved.nonce) throw new Error("로그인 요청이 맞지 않아요. 다시 시도해 주세요.");
    if (!payload.email || payload.email_verified !== true) throw new Error("이메일이 확인된 Google 계정만 쓸 수 있어요.");
    return { sub: String(payload.sub), email: String(payload.email), next };
  }
  if (p === "kakao") {
    const tok = await token("https://kauth.kakao.com/oauth/token", { ...common, redirect_uri: redirect(p) });
    if (!tok.id_token) throw new Error("카카오 응답에 신원 정보가 없어요. 카카오 개발자 콘솔에서 OpenID Connect를 켜 주세요.");
    const { payload } = await jwtVerify(String(tok.id_token), KAKAO_JWKS, { issuer: "https://kauth.kakao.com", audience: key.clientId });
    if (payload.nonce !== saved.nonce) throw new Error("로그인 요청이 맞지 않아요. 다시 시도해 주세요.");
    return { sub: `kakao:${payload.sub}`, email: typeof payload.email === "string" ? payload.email : "", next };
  }
  // 네이버: 접근 토큰으로 회원 정보 API를 부른다
  const tok = await token("https://nid.naver.com/oauth2.0/token", { ...common, state });
  if (!tok.access_token) throw new Error("네이버 응답에 접근 토큰이 없어요.");
  const me = await fetch("https://openapi.naver.com/v1/nid/me", { headers: { authorization: `Bearer ${tok.access_token}` } });
  const j = (await me.json().catch(() => ({}))) as { resultcode?: string; response?: { id?: string; email?: string } };
  if (!me.ok || j.resultcode !== "00" || !j.response?.id) throw new Error("네이버 회원 정보를 받지 못했어요.");
  return { sub: `naver:${j.response.id}`, email: j.response.email ?? "", next };
}
