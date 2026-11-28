import "server-only";
import { DeleteCommand, GetCommand, PutCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, param, TABLE } from "../aws";
import { site } from "@/site";
import { ymd, zoneHint } from "@/lib/zone";
import { getLang, getT } from "@/i18n/server";
import type { Keys, Lang } from "@/i18n/core";
import { nickCharsOk, nickOk } from "@/lib/nick";

export type Grade = "admin" | "staff" | "member" | "new";
export type User = {
  sub: string; // 로그인 계정 고유 번호(Google은 그대로, 카카오·네이버는 "kakao:"·"naver:" 접두)
  email: string;
  nick?: string;
  grade: Grade;
  joined: string; // ISO
  otp: boolean;
  otpDue: string; // YYYY-MM-DD(KST). 일반 회원 OTP 설정 기한
  otpSecretEnc?: string;
  otpPendingEnc?: string;
  recovery?: string[]; // sha256 해시
  nickChangedAt?: string;
  block?: string; // ''|'1'|'7'|'30'|'forever'
  blockUntil?: string;
  withdrawnAt?: string;
  cmtCount?: number; // 지금까지 단 댓글 수(자동 승급 판단용, 지워도 줄지 않음)
  firstCommentAt?: string; // 첫 댓글 시각
  otpLastStep?: number; // 마지막으로 받은 OTP의 30초 칸 번호(같은 숫자를 두 번 못 쓰게)
  otpFails?: number; // OTP 연속 실패 수(세션이 아니라 계정에 센다)
  otpFailAt?: number;
  passkey?: boolean; // 패스키가 하나 이상(패스키 로그인은 OTP를 거친 것과 같이 본다)
};

export const OTP_GRACE_DAYS = 15;
export const OTP_REQUIRED = (g: Grade) => g === "admin" || g === "staff";
/** 2단계 보안을 갖춘 계정: OTP 또는 패스키 */
export const strongAuth = (u: User) => !!(u.otp || u.passkey);

/** 사이트 시간대의 오늘(OTP 기한은 날짜 단위) */
const today = () => ymd(zoneHint());
const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * 86400000).toISOString().slice(0, 10);
export const daysLeft = (due: string) => Math.round((Date.parse(due) - Date.parse(today())) / 86400000);

/** 닉네임을 다시 바꿀 수 있는 시각(아직 안 되면 ISO, 지금 되면 null). 관리자는 제한 없음 */
export function renameAvailableAt(u: User): string | null {
  if (u.grade === "admin" || !u.nickChangedAt) return null;
  const t = Date.parse(u.nickChangedAt) + 30 * 86400000;
  return t > Date.now() ? new Date(t).toISOString() : null;
}

export type OtpState = "on" | "required" | "grace" | "overdue";

/** 댓글을 달 때 부른다: 댓글 수와 첫 댓글 시각을 남기고, 자동 승급이 켜져 있으면 확인한다. 승급하면 true. */
export async function recordComment(sub: string, rule: { on: boolean; days: number; comments: number }): Promise<boolean> {
  const now = new Date().toISOString();
  const r = await ddb().send(new UpdateCommand({ TableName: TABLE, Key: key(sub), UpdateExpression: "ADD cmtCount :one SET firstCommentAt = if_not_exists(firstCommentAt, :now), lastCommentAt = :now", ExpressionAttributeValues: { ":one": 1, ":now": now }, ReturnValues: "ALL_NEW" }));
  return maybePromote(r.Attributes as unknown as User, rule);
}

/** 자동 승급(관리 → 회원에서 켬): 새내기이고, 첫 댓글로부터 days일이 지났고, 댓글이 comments개 이상이면 정회원으로. 로그인할 때도 확인한다. */
export async function maybePromote(u: User, rule: { on: boolean; days: number; comments: number }): Promise<boolean> {
  if (!rule.on || u.grade !== "new" || !u.firstCommentAt) return false;
  if ((u.cmtCount ?? 0) < rule.comments || Date.now() - Date.parse(u.firstCommentAt) < rule.days * 86400000) return false;
  try {
    await ddb().send(new UpdateCommand({ TableName: TABLE, Key: key(u.sub), UpdateExpression: "SET grade = :m, promotedAt = :t", ConditionExpression: "grade = :n", ExpressionAttributeValues: { ":m": "member", ":n": "new", ":t": new Date().toISOString() } }));
    return true;
  } catch { return false; }
}
export function otpState(u: User): OtpState {
  if (strongAuth(u)) return "on";
  if (OTP_REQUIRED(u.grade)) return "required";
  return daysLeft(u.otpDue) >= 0 ? "grace" : "overdue";
}

const key = (sub: string) => ({ PK: `USER#${sub}`, SK: "META" });

export async function getUser(sub: string): Promise<User | null> {
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: key(sub) }));
  return r.Item && !r.Item.withdrawnAt ? (r.Item as unknown as User) : null;
}

async function adminEmails(): Promise<string[]> {
  const name = process.env.ADMIN_EMAILS_PARAM;
  if (!name) return [];
  try { return (await param(name)).split(",").map((s) => s.trim().toLowerCase()).filter(Boolean); } catch { return []; }
}

/** 로그인 뒤(Google·카카오·네이버): 회원이 없으면 새내기로 만들고, 관리자 목록 이메일이면 관리자로 올린다.
    카카오·네이버는 이메일을 주지 않을 수 있다(빈 값). 그 계정은 이메일로 관리자가 될 수 없다. */
export async function upsertFromLogin(sub: string, email: string): Promise<User> {
  const admins = await adminEmails();
  const isAdmin = !!email && admins.includes(email.toLowerCase());
  const existing = await getUser(sub);
  if (existing) {
    if (isAdmin && existing.grade !== "admin") {
      await ddb().send(new UpdateCommand({ TableName: TABLE, Key: key(sub), UpdateExpression: "SET grade = :g", ExpressionAttributeValues: { ":g": "admin" } }));
      existing.grade = "admin";
    }
    return existing;
  }
  const joined = new Date().toISOString();
  const u: User = { sub, email, grade: isAdmin ? "admin" : "new", joined, otp: false, otpDue: addDays(today(), OTP_GRACE_DAYS) };
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { ...key(sub), GSI1PK: "USERS", GSI1SK: joined, ...u } }));
  return u;
}

/** 패스키로 가입: 회원을 만들고 닉네임을 잡는다. 닉네임을 못 잡으면(그 사이 누가 씀) 회원을 지우고 문제를 돌려준다 */
export async function createPasskeyUser(sub: string, nick: string, grade: Grade): Promise<User | string> {
  const joined = new Date().toISOString();
  const u: User = { sub, email: "", grade, joined, otp: false, otpDue: addDays(today(), OTP_GRACE_DAYS), passkey: true };
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { ...key(sub), GSI1PK: "USERS", GSI1SK: joined, ...u }, ConditionExpression: "attribute_not_exists(PK)" }));
  const p = await setNick(u, nick);
  if (p) { await ddb().send(new DeleteCommand({ TableName: TABLE, Key: key(sub) })); return p; }
  return { ...u, nick };
}
/** 닉네임을 쓸 수 있는지(형식·예약어·이미 있음) */
export async function nickAvailable(nick: string, admin = false): Promise<string> {
  const t = await getT("public");
  const lang = await getLang();
  const p = admin ? (nickOk(nick, lang) ? "" : "err.nickRuleAdmin") : nickProblem(nick, lang);
  if (p) return t(p);
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `NICK#${nick.toLowerCase()}`, SK: "META" } }));
  return r.Item ? t("err.nickTaken") : "";
}

/** @닉네임 자동 완성용 색인: 첫 글자로 나누고 소문자 닉네임으로 앞부분 찾기 */
export const nickIndex = (lower: string) => ({ GSI1PK: `NICKIDX#${lower[0]}`, GSI1SK: lower });

const RESERVED = [site.name.toLowerCase(), ...site.altNames.map((n) => n.toLowerCase()), "관리자", "운영자", "운영진", "admin", "staff", "moderator"]; // 예약어(화면 문구 아님) i18n-ok
/** 닉네임 형식 문제의 사전 키(없으면 "") */
export function nickProblem(v: string, lang: Lang): Keys["public"] | "" {
  if (v.length < 2 || v.length > 12) return "auth.nick.length";
  if (!nickCharsOk(v, lang)) return "auth.nick.chars";
  if (RESERVED.some((r) => v.toLowerCase().includes(r))) return "err.nickReserved";
  return "";
}

/** 닉네임 정하기·바꾸기. 같은 닉네임은 NICK# 항목으로 먼저 잡아 둔다(동시에 두 사람이 같은 이름을 못 잡게). */
export async function setNick(u: User, nick: string): Promise<string> {
  // 관리자 계정은 예약어 검사를 하지 않는다(사이트 이름을 닉네임으로 쓸 수 있게)
  const t = await getT("public");
  const lang = await getLang();
  const p = u.grade === "admin" ? (nickOk(nick, lang) ? "" : "err.nickRuleAdmin") : nickProblem(nick, lang);
  if (p) return t(p);
  const lower = nick.toLowerCase();
  if (u.nick?.toLowerCase() === lower) return "";
  try {
    await ddb().send(new TransactWriteCommand({
      TransactItems: [
        { Put: { TableName: TABLE, Item: { PK: `NICK#${lower}`, SK: "META", sub: u.sub, nick, ...nickIndex(lower) }, ConditionExpression: "attribute_not_exists(PK)" } },
        { Update: { TableName: TABLE, Key: key(u.sub), UpdateExpression: "SET nick = :n, nickChangedAt = :t", ExpressionAttributeValues: { ":n": nick, ":t": new Date().toISOString() } } },
      ],
    }));
  } catch (e) {
    if ((e as { name?: string }).name === "TransactionCanceledException") return t("err.nickTaken");
    throw e;
  }
  if (u.nick) await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `NICK#${u.nick.toLowerCase()}`, SK: "META" } }));
  return "";
}

export async function updateUser(sub: string, fields: Partial<User>, remove: (keyof User)[] = []) {
  const sets = Object.keys(fields).map((k, i) => `#k${i} = :v${i}`);
  const names: Record<string, string> = {}, values: Record<string, unknown> = {};
  Object.entries(fields).forEach(([k, v], i) => { names[`#k${i}`] = k; values[`:v${i}`] = v; });
  remove.forEach((k, i) => { names[`#r${i}`] = k; });
  const expr = [sets.length ? `SET ${sets.join(", ")}` : "", remove.length ? `REMOVE ${remove.map((_, i) => `#r${i}`).join(", ")}` : ""].filter(Boolean).join(" ");
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: key(sub), UpdateExpression: expr, ExpressionAttributeNames: names, ...(sets.length ? { ExpressionAttributeValues: values } : {}) }));
}

/** 탈퇴: 바로 보이지 않게 하고 30일 뒤 지운다(ttl). 닉네임 자리는 바로 푼다. */
export async function withdraw(u: User) {
  const ttl = Math.floor(Date.now() / 1000) + 30 * 86400;
  await updateUser(u.sub, { withdrawnAt: new Date().toISOString(), ttl } as Partial<User>);
  if (u.nick) await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `NICK#${u.nick.toLowerCase()}`, SK: "META" } }));
}
