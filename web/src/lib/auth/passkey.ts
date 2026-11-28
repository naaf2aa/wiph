import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON, type AuthenticatorTransport,
} from "@simplewebauthn/server";
import { ddb, SITE_URL, TABLE } from "../aws";
import { getUser, updateUser, type User } from "./users";
import { getT } from "@/i18n/server";

/* 패스키(WebAuthn). 비밀번호 없이 기기(지문·얼굴·화면 잠금)로 가입·로그인한다.
   - 자격 증명: PASSKEY#<id> / META { sub, publicKey, counter, transports, rpID, name }, 회원별 목록은 GSI1 PASSKEYS#<sub>
   - 확인용 무작위 값(challenge): WEBAUTHN#<번호>(5분), 번호는 쿠키 dv_wa
   - 패스키는 도메인(rpID)에 묶인다. 도메인을 바꾸면 새 주소에서 다시 등록한다(복구 코드나 도메인 연결 때 넘기기로)
   - 패스키로 들어온 세션은 OTP 확인을 거친 것과 같이 본다(기기 잠금 + 기기 안 비밀키 = 2단계) */
const WA_COOKIE = "dv_wa";
export const rpID = () => new URL(SITE_URL).hostname;
const origin = () => SITE_URL;
const b64u = (u: Uint8Array) => Buffer.from(u).toString("base64url");

export type Passkey = { id: string; sub: string; publicKey: string; counter: number; transports?: string[]; rpID: string; name: string; createdAt: string; usedAt?: string };

async function putChallenge(challenge: string, data: Record<string, unknown>) {
  const id = randomBytes(18).toString("base64url");
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `WEBAUTHN#${id}`, SK: "META", challenge, ...data, ttl: Math.floor(Date.now() / 1000) + 300 } }));
  (await cookies()).set(WA_COOKIE, id, { httpOnly: true, secure: SITE_URL.startsWith("https://"), sameSite: "strict", path: "/api/auth/passkey", maxAge: 300 });
}
async function takeChallenge(): Promise<Record<string, unknown> | null> {
  const jar = await cookies();
  const id = jar.get(WA_COOKIE)?.value;
  jar.delete({ name: WA_COOKIE, path: "/api/auth/passkey" });
  if (!id) return null;
  const r = await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `WEBAUTHN#${id}`, SK: "META" }, ReturnValues: "ALL_OLD" }));
  const it = r.Attributes;
  return it && it.ttl > Date.now() / 1000 ? it : null;
}

export async function listPasskeys(sub: string): Promise<Passkey[]> {
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": `PASSKEYS#${sub}` } }));
  return (r.Items ?? []) as unknown as Passkey[];
}

/** 등록 시작. user가 있으면 그 회원에 더하고, 없으면 새 회원(sub를 미리 정해 둔다) */
export async function registrationOptions(p: { user?: User; nick: string; extra?: Record<string, unknown> }) {
  const sub = p.user?.sub ?? `pk:${randomBytes(12).toString("base64url")}`;
  const existing = p.user ? await listPasskeys(sub) : [];
  const opts = await generateRegistrationOptions({
    rpName: new URL(SITE_URL).hostname, rpID: rpID(), userName: p.nick, userDisplayName: p.nick, userID: new TextEncoder().encode(sub),
    attestationType: "none", excludeCredentials: existing.filter((k) => k.rpID === rpID()).map((k) => ({ id: k.id, transports: k.transports as AuthenticatorTransport[] })),
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  await putChallenge(opts.challenge, { kind: "register", sub, nick: p.nick, isNew: !p.user, ...p.extra });
  return opts;
}

/** 등록 확인. 맞으면 자격 증명을 저장하고 시작할 때 맡긴 값(sub, nick, isNew, …)을 돌려준다 */
export async function verifyRegistration(response: RegistrationResponseJSON, name: string): Promise<{ sub: string; nick: string; isNew: boolean; extra: Record<string, unknown> } | { error: string }> {
  const ch = await takeChallenge();
  if (!ch || ch.kind !== "register") return { error: (await getT("public"))("err.registerExpired") };
  let v;
  try { v = await verifyRegistrationResponse({ response, expectedChallenge: String(ch.challenge), expectedOrigin: origin(), expectedRPID: rpID(), requireUserVerification: false }); }
  catch (e) { console.error("passkey register", e); return { error: (await getT("public"))("err.passkeyVerify") }; }
  if (!v.verified) return { error: (await getT("public"))("err.passkeyVerify") };
  const c = v.registrationInfo.credential, sub = String(ch.sub), now = new Date().toISOString();
  await ddb().send(new PutCommand({
    TableName: TABLE,
    Item: { PK: `PASSKEY#${c.id}`, SK: "META", GSI1PK: `PASSKEYS#${sub}`, GSI1SK: now, id: c.id, sub, publicKey: b64u(c.publicKey), counter: c.counter, transports: c.transports ?? [], rpID: rpID(), name: name.slice(0, 40) || "Passkey", createdAt: now },
    ConditionExpression: "attribute_not_exists(PK)",
  }));
  const { PK: _a, SK: _b, challenge: _c, kind: _d, sub: _e, nick, isNew, ttl: _f, ...extra } = ch;
  void _a; void _b; void _c; void _d; void _e; void _f;
  return { sub, nick: String(nick), isNew: !!isNew, extra };
}

/** 로그인 시작: 이 사이트에 저장된 패스키 아무거나(기기가 고르게) */
export async function authenticationOptions() {
  const opts = await generateAuthenticationOptions({ rpID: rpID(), userVerification: "preferred" });
  await putChallenge(opts.challenge, { kind: "login" });
  return opts;
}

export async function verifyAuthentication(response: AuthenticationResponseJSON): Promise<{ user: User } | { error: string }> {
  const ch = await takeChallenge();
  if (!ch || ch.kind !== "login") return { error: (await getT("public"))("err.loginExpired") };
  const k = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `PASSKEY#${response.id}`, SK: "META" } }))).Item as Passkey | undefined;
  if (!k || k.rpID !== rpID()) return { error: (await getT("public"))("err.passkeyOtherSite") };
  let v;
  try {
    v = await verifyAuthenticationResponse({ response, expectedChallenge: String(ch.challenge), expectedOrigin: origin(), expectedRPID: rpID(), requireUserVerification: false,
      credential: { id: k.id, publicKey: new Uint8Array(Buffer.from(k.publicKey, "base64url")), counter: k.counter, transports: k.transports } });
  } catch (e) { console.error("passkey login", e); return { error: (await getT("public"))("err.passkeyVerify") }; }
  if (!v.verified) return { error: (await getT("public"))("err.passkeyVerify") };
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `PASSKEY#${k.id}`, SK: "META" }, UpdateExpression: "SET #c = :c, usedAt = :t", ExpressionAttributeNames: { "#c": "counter" }, ExpressionAttributeValues: { ":c": v.authenticationInfo.newCounter, ":t": new Date().toISOString() } }));
  const user = await getUser(k.sub);
  return user ? { user } : { error: (await getT("public"))("err.goneUser") };
}

export async function removePasskey(sub: string, id: string): Promise<boolean> {
  const all = await listPasskeys(sub);
  if (!all.some((k) => k.id === id)) return false;
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `PASSKEY#${id}`, SK: "META" } }));
  if (all.length === 1) await updateUser(sub, { passkey: false });
  return true;
}

/* 복구 코드(OTP와 같은 칸을 쓴다): 패스키를 잃었거나 도메인을 바꿨을 때 닉네임 + 코드로 들어와 새 패스키를 등록한다 */
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const recHash = (sub: string, code: string) => createHash("sha256").update(`${sub}:${code.replace(/[^A-Z0-9]/gi, "").toUpperCase()}`).digest("base64url");
export async function newRecoveryCodes(sub: string): Promise<string[]> {
  const codes = Array.from({ length: 10 }, () => { const s = Array.from({ length: 8 }, () => ALPHA[randomInt(ALPHA.length)]).join(""); return `${s.slice(0, 4)}-${s.slice(4)}`; });
  await updateUser(sub, { recovery: codes.map((c) => recHash(sub, c)) });
  return codes;
}
/** 닉네임 + 복구 코드. 5번 틀리면 15분 잠근다. 맞으면 그 코드는 지운다 */
export async function redeemRecovery(nick: string, code: string): Promise<{ user: User } | { error: string }> {
  const n = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `NICK#${nick.trim().toLowerCase()}`, SK: "META" } }))).Item;
  const u = n ? await getUser(String(n.sub)) : null;
  const fail = { error: (await getT("public"))("err.recoveryBad") };
  if (!u || !u.recovery?.length) return fail;
  if ((u.otpFails ?? 0) >= 5 && u.otpFailAt && Date.now() - u.otpFailAt < 15 * 60000) return { error: (await getT("public"))("err.locked15") };
  const h = recHash(u.sub, code);
  if (!u.recovery.includes(h)) { await updateUser(u.sub, { otpFails: (u.otpFails ?? 0) + 1, otpFailAt: Date.now() }); return fail; }
  await updateUser(u.sub, { recovery: u.recovery.filter((x) => x !== h), otpFails: 0 });
  return { user: u };
}
