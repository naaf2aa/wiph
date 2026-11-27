import "server-only";
import { createHash, randomInt } from "node:crypto";
import { Secret, TOTP } from "otpauth";
import QRCode from "qrcode";
import { decryptFor, encryptFor } from "../aws";
import { updateUser, type User } from "./users";
import { site } from "@/site";

/* TOTP(30초, 6자리, SHA-1: 대부분의 인증 앱 기본값). 비밀키는 KMS로 암호화해 저장한다. */
const totp = (secret: string, label: string) => new TOTP({ issuer: site.name, label, algorithm: "SHA1", digits: 6, period: 30, secret: Secret.fromBase32(secret) });
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const recHash = (sub: string, code: string) => createHash("sha256").update(`${sub}:${code.replace(/[^A-Z0-9]/gi, "").toUpperCase()}`).digest("base64url");

/** 설정 화면용: 임시 비밀키를 만들어(이미 있으면 그대로) QR과 직접 입력 키를 돌려준다. */
export async function pendingSetup(u: User): Promise<{ qrSvg: string; key: string }> {
  let secret: string;
  if (u.otpPendingEnc) secret = await decryptFor(u.sub, u.otpPendingEnc);
  else {
    secret = new Secret({ size: 20 }).base32;
    await updateUser(u.sub, { otpPendingEnc: await encryptFor(u.sub, secret) });
  }
  const uri = totp(secret, u.nick ?? u.email).toString();
  const qrSvg = await QRCode.toString(uri, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#121418", light: "#FFFFFF" } });
  return { qrSvg, key: secret.replace(/(.{4})/g, "$1 ").trim() };
}

const check = (secret: string, label: string, code: string) => totp(secret, label).validate({ token: code, window: 1 }) !== null;
/** 맞으면 그 숫자가 속한 30초 칸 번호, 틀리면 null */
const stepOf = (secret: string, label: string, code: string) => {
  const d = totp(secret, label).validate({ token: code, window: 1 });
  return d === null ? null : Math.floor(Date.now() / 30000) + d;
};

/** 설정 마치기: 임시 비밀키로 6자리를 확인하고 정식 비밀키로 옮긴 뒤 복구 코드 10개를 돌려준다. */
export async function enableOtp(u: User, code: string): Promise<string[] | null> {
  if (u.otp || !u.otpPendingEnc) return null;
  const secret = await decryptFor(u.sub, u.otpPendingEnc);
  if (!check(secret, u.nick ?? u.email, code)) return null;
  const codes = Array.from({ length: 10 }, () => { const s = Array.from({ length: 8 }, () => ALPHA[randomInt(ALPHA.length)]).join(""); return `${s.slice(0, 4)}-${s.slice(4)}`; });
  await updateUser(u.sub, { otp: true, otpSecretEnc: u.otpPendingEnc, recovery: codes.map((c) => recHash(u.sub, c)) }, ["otpPendingEnc"]);
  return codes;
}

/** 로그인 2단계: 6자리 또는 복구 코드(한 번 쓰면 지운다). */
export async function verifyOtp(u: User, input: string): Promise<"ok" | "recovery" | false> {
  const v = input.trim();
  if (/^\d{6}$/.test(v)) {
    if (!u.otpSecretEnc) return false;
    const step = stepOf(await decryptFor(u.sub, u.otpSecretEnc), u.nick ?? u.email, v);
    // 이미 쓴 숫자(같은 칸이나 그 앞)는 다시 받지 않는다. 엿본 숫자를 30초 안에 다시 쓰는 것을 막는다.
    if (step === null || (u.otpLastStep !== undefined && step <= u.otpLastStep)) return false;
    await updateUser(u.sub, { otpLastStep: step });
    return "ok";
  }
  const h = recHash(u.sub, v);
  if (u.recovery?.includes(h)) {
    await updateUser(u.sub, { recovery: u.recovery.filter((x) => x !== h) });
    return "recovery";
  }
  return false;
}
