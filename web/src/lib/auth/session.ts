import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { DeleteCommand, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, SITE_URL, TABLE } from "../aws";
import { getUser, OTP_REQUIRED, strongAuth, type User } from "./users";

/* 세션: 쿠키에는 무작위 토큰만 두고, DynamoDB에는 그 해시로 저장한다(토큰이 새도 DB 값으로는 쿠키를 못 만든다).
   쿠키는 사이트 주소(site.config.json의 domain) 전용(Domain 없음), HttpOnly, Secure, SameSite=Lax. */
export const COOKIE = "dv_sess";
const DAYS = 30;
const hash = (t: string) => createHash("sha256").update(t).digest("base64url");

export type Stage = "nick" | "otp" | "ok";
export type Session = { id: string; sub: string; stage: Stage; otpVerified: boolean; otpFails?: number; otpFailAt?: number };

const secure = SITE_URL.startsWith("https://");

/** strong: 패스키·복구 코드로 들어옴(OTP 확인을 거친 것과 같이 본다) */
export async function createSession(user: User, strong = false): Promise<Stage> {
  const token = randomBytes(32).toString("base64url");
  const stage: Stage = !user.nick ? "nick" : strong ? "ok" : user.otp ? "otp" : "ok";
  const ttl = Math.floor(Date.now() / 1000) + DAYS * 86400;
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `SESS#${hash(token)}`, SK: "META", sub: user.sub, stage, otpVerified: strong, createdAt: new Date().toISOString(), ttl } }));
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: DAYS * 86400 });
  return stage;
}

export async function getSession(): Promise<Session | null> {
  if (!TABLE) return null;
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const id = hash(token);
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `SESS#${id}`, SK: "META" } }));
  if (!r.Item || (r.Item.ttl && r.Item.ttl < Date.now() / 1000)) return null;
  return { id, sub: r.Item.sub, stage: r.Item.stage, otpVerified: !!r.Item.otpVerified, otpFails: r.Item.otpFails, otpFailAt: r.Item.otpFailAt };
}

export async function updateSession(id: string, fields: Partial<Omit<Session, "id" | "sub">>) {
  const ks = Object.keys(fields);
  await ddb().send(new UpdateCommand({
    TableName: TABLE, Key: { PK: `SESS#${id}`, SK: "META" },
    UpdateExpression: `SET ${ks.map((k, i) => `#k${i} = :v${i}`).join(", ")}`,
    ExpressionAttributeNames: Object.fromEntries(ks.map((k, i) => [`#k${i}`, k])),
    ExpressionAttributeValues: Object.fromEntries(ks.map((k, i) => [`:v${i}`, (fields as Record<string, unknown>)[k]])),
  }));
}

export async function destroySession() {
  const s = await getSession();
  if (s) await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `SESS#${s.id}`, SK: "META" } }));
  (await cookies()).delete(COOKIE);
}

/** 로그인을 마친(닉네임·OTP 단계를 지난) 사람. 화면에 쓰는 정보만 돌려준다. */
export async function currentUser(): Promise<{ session: Session; user: User } | null> {
  const s = await getSession();
  if (!s || s.stage !== "ok") return null;
  const user = await getUser(s.sub);
  return user ? { session: s, user } : null;
}

/** 관리 기능: 관리자·운영진 + OTP 확인된 세션만 */
export async function requireStaff(): Promise<{ session: Session; user: User } | null> {
  const c = await currentUser();
  if (!c || !OTP_REQUIRED(c.user.grade) || !strongAuth(c.user) || !c.session.otpVerified) return null;
  return c;
}

/** 상태를 바꾸는 POST는 우리 사이트에서 온 것만 받는다(CSRF 방지, SameSite에 더해). */
export async function sameOrigin(): Promise<boolean> {
  const h = await headers();
  const origin = h.get("origin");
  if (!origin) return false;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return origin === SITE_URL || (!!host && origin === `${secure ? "https" : "http"}://${host}`);
}
