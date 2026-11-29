import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { GetAccountCommand, GetEmailIdentityCommand, SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { createTransport, type Transporter } from "nodemailer";
import { DOCKER, ddb, REGION, TABLE } from "./aws";
import { SITE_URL } from "@/site";
import { getSite } from "./brand";
import { getLang, getT } from "@/i18n/server";
import { LANG_TAG } from "@/i18n/core";

/* 이메일 구독(새 글 알림). AWS SES로 보낸다. 관리 > 구독에서 켜야 구독 칸이 보인다.
   - 구독자: MAILSUB#<메일 해시>/META { email, status: pending|active, secret, at, confirmedAt }
     확인 메일의 링크를 눌러야 active가 된다(이중 확인). 확인 전 항목은 3일 뒤 TTL로 지워진다.
     active는 GSI1PK MAILSUBS로 모아 새 글 알림을 돌린다.
   - 링크 열쇠: <해시>.<secret>. secret은 구독자마다 무작위(구독을 다시 하면 바뀐다).
   - 수신 거부: 메일마다 List-Unsubscribe(한 번 눌러 해지, RFC 8058)와 바닥글 링크를 단다.
   - 반송·스팸 신고 주소는 SES 계정 단위 차단 목록이 막는다(Terraform). */
const ses = new SESv2Client({ region: REGION });
export const DOMAIN = new URL(SITE_URL).hostname;
export type MailSettings = { on?: boolean; from?: string };
export type MailSub = { id: string; email: string; status: "pending" | "active"; secret: string; at: string; confirmedAt?: string };
export const EMAIL_RE = /^[^\s@<>"']{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/i;
export const mailId = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 32);

export async function getMailSettings(): Promise<MailSettings> {
  if (!TABLE) return {};
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "MAIL" } }));
  return { on: !!r.Item?.on, from: r.Item?.from };
}
export async function saveMailSettings(s: MailSettings): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "MAIL", ...s } }));
}
const fromAddr = (s: MailSettings, name: string) => `"${name.replace(/"/g, "")}" <${(s.from || "noreply").replace(/[^a-z0-9._-]/gi, "")}@${DOMAIN}>`;

/** 발송 상태: SES 승인(샌드박스 여부), 도메인 인증, 하루 한도 */
export async function mailStatus(): Promise<{ production: boolean; verified: boolean; dkim: string; quota?: number; sent24?: number; error?: string }> {
  if (DOCKER) {
    // 도커: SES 대신 운영자가 .env에 넣은 SMTP 서버(SMTP_URL)로 보낸다. 연결만 확인한다(5초 제한).
    if (!process.env.SMTP_URL) return { production: false, verified: false, dkim: "SMTP" };
    try { await Promise.race([smtp().verify(), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 5000))]); return { production: true, verified: true, dkim: "SMTP" }; }
    catch (e) { return { production: false, verified: false, dkim: "SMTP", error: (e as Error).message.slice(0, 120) }; }
  }
  try {
    const [a, i] = await Promise.all([ses.send(new GetAccountCommand({})), ses.send(new GetEmailIdentityCommand({ EmailIdentity: DOMAIN }))]);
    return { production: !!a.ProductionAccessEnabled, verified: !!i.VerifiedForSendingStatus, dkim: i.DkimAttributes?.Status ?? "NOT_STARTED", quota: a.SendQuota?.Max24HourSend, sent24: a.SendQuota?.SentLast24Hours };
  } catch (e) { return { production: false, verified: false, dkim: "UNKNOWN", error: (e as Error).name }; }
}

export async function getSub(id: string): Promise<MailSub | null> {
  if (!/^[0-9a-f]{32}$/.test(id)) return null;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `MAILSUB#${id}`, SK: "META" } }));
  return (r.Item as MailSub | undefined) ?? null;
}
/** 링크 열쇠(<해시>.<secret>)로 구독자를 찾는다 */
export async function subByToken(token: string): Promise<MailSub | null> {
  const [id, secret] = String(token).split(".");
  const s = await getSub(id ?? "");
  if (!s || !secret) return null;
  const a = Buffer.from(s.secret), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b) ? s : null;
}
const tokenOf = (s: MailSub) => `${s.id}.${s.secret}`;
const unsubUrl = (s: MailSub) => `${SITE_URL}/subscribe?u=${tokenOf(s)}`;
const oneClickUrl = (s: MailSub) => `${SITE_URL}/api/subscribe?unsub=${tokenOf(s)}`;

let _smtp: Transporter | null = null;
const smtp = () => (_smtp ??= createTransport(process.env.SMTP_URL));
async function send(to: string, subject: string, text: string, html: string, s: MailSettings, sub?: MailSub) {
  if (DOCKER) {
    await smtp().sendMail({
      from: fromAddr(s, (await getSite()).name), to, subject, text, html,
      ...(sub ? { headers: { "List-Unsubscribe": `<${oneClickUrl(sub)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
    });
    return;
  }
  await ses.send(new SendEmailCommand({
    FromEmailAddress: fromAddr(s, (await getSite()).name), Destination: { ToAddresses: [to] },
    Content: { Simple: {
      Subject: { Data: subject, Charset: "UTF-8" },
      Body: { Text: { Data: text, Charset: "UTF-8" }, Html: { Data: html, Charset: "UTF-8" } },
      ...(sub ? { Headers: [{ Name: "List-Unsubscribe", Value: `<${oneClickUrl(sub)}>` }, { Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" }] } : {}),
    } },
  }));
}
const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
function layout(inner: string, foot: string, name: string, lang = "ko") {
  return `<!doctype html><html lang="${lang}"><body style="margin:0;padding:24px 12px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#18181b">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;padding:28px 24px;line-height:1.7">
<div style="font-size:13px;color:#71717a;margin-bottom:18px">${esc(name)}</div>${inner}</div>
<div style="max-width:560px;margin:14px auto 0;font-size:12px;color:#71717a;line-height:1.6;text-align:center">${foot}</div></body></html>`;
}

/** 구독 신청: 확인 메일을 보낸다. 이미 구독 중이면 아무것도 보내지 않는다(누가 구독했는지 드러내지 않게 답은 같다). */
export async function requestSub(emailRaw: string): Promise<"sent" | "throttled"> {
  const email = emailRaw.trim().toLowerCase(), id = mailId(email), s = await getMailSettings();
  const prev = await getSub(id);
  if (prev?.status === "active") return "sent";
  if (prev && Date.now() - Date.parse(prev.at) < 10 * 60_000) return "throttled";
  // 사이트 전체로 한 시간에 확인 메일 100통까지(남의 주소로 대량 신청하는 것을 막는다)
  const hour = Math.floor(Date.now() / 3600000);
  try {
    await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: "SITE", SK: `MAILRATE#${hour}` }, UpdateExpression: "ADD n :one SET #t = :ttl", ConditionExpression: "attribute_not_exists(n) OR n < :max", ExpressionAttributeNames: { "#t": "ttl" }, ExpressionAttributeValues: { ":one": 1, ":max": 100, ":ttl": Math.floor(Date.now() / 1000) + 7200 } }));
  } catch { return "throttled"; }
  const sub: MailSub = { id, email, status: "pending", secret: randomBytes(16).toString("hex"), at: new Date().toISOString() };
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `MAILSUB#${id}`, SK: "META", ...sub, ttl: Math.floor(Date.now() / 1000) + 3 * 86400 } }));
  const link = `${SITE_URL}/subscribe?c=${tokenOf(sub)}`;
  const nm = (await getSite()).name;
  const [t, lang] = await Promise.all([getT("mail"), getLang()]);
  await send(email, t("confirm.subject", { name: nm }),
    `${t("confirm.textLead", { name: nm })}\n${link}\n\n${t("confirm.ignore")}`,
    layout(`<h1 style="font-size:20px;margin:0 0 12px">${esc(t("confirm.title"))}</h1><p style="margin:0 0 20px">${esc(t("confirm.htmlLead", { name: nm }))}</p><p style="margin:0 0 20px"><a href="${link}" style="display:inline-block;background:#18181b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">${esc(t("confirm.button"))}</a></p><p style="margin:0;font-size:13px;color:#71717a">${esc(t("confirm.ignore"))}</p>`, esc(SITE_URL), nm, LANG_TAG[lang]),
    s);
  return "sent";
}
export async function confirmSub(s: MailSub): Promise<void> {
  const now = new Date().toISOString();
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `MAILSUB#${s.id}`, SK: "META" }, UpdateExpression: "SET #s = :a, confirmedAt = :n, GSI1PK = :g, GSI1SK = :n REMOVE #t", ExpressionAttributeNames: { "#s": "status", "#t": "ttl" }, ExpressionAttributeValues: { ":a": "active", ":n": now, ":g": "MAILSUBS" } }));
}
export async function dropSub(id: string): Promise<void> {
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `MAILSUB#${id}`, SK: "META" } }));
}
export async function countSubs(): Promise<number> {
  if (!TABLE) return 0;
  let n = 0, start: Record<string, unknown> | undefined;
  do {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "MAILSUBS" }, Select: "COUNT", ExclusiveStartKey: start }));
    n += r.Count ?? 0; start = r.LastEvaluatedKey;
  } while (start);
  return n;
}

export type PostMail = { title: string; excerpt: string; url: string; image?: string };
/** 새 글 메일: 구독자를 한 쪽씩 돌며 보낸다(초당 약 10통). 다음 쪽 위치를 돌려준다. */
export async function mailPage(p: PostMail, cursor?: Record<string, unknown>): Promise<{ sent: number; next?: Record<string, unknown> }> {
  const s = await getMailSettings();
  if (!s.on) return { sent: 0 };
  const nm = (await getSite()).name;
  const [t, lang] = await Promise.all([getT("mail"), getLang()]);
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "MAILSUBS" }, Limit: 40, ExclusiveStartKey: cursor }));
  const subs = (r.Items ?? []) as MailSub[];
  let sent = 0;
  for (let i = 0; i < subs.length; i += 8) {
    const t0 = Date.now();
    sent += (await Promise.all(subs.slice(i, i + 8).map(async (sub) => {
      try {
        await send(sub.email, p.title,
          `${p.title}\n\n${p.excerpt}\n\n${t("post.readText", { url: p.url })}\n\n--\n${t("post.why", { name: nm })} ${t("post.unsubText", { url: unsubUrl(sub) })}`,
          layout(`${p.image ? `<a href="${p.url}"><img src="${p.image}" alt="" width="512" style="display:block;width:100%;height:auto;border-radius:10px;margin:0 0 18px"></a>` : ""}<h1 style="font-size:22px;line-height:1.4;margin:0 0 10px"><a href="${p.url}" style="color:#18181b;text-decoration:none">${esc(p.title)}</a></h1>${p.excerpt ? `<p style="margin:0 0 20px;color:#3f3f46">${esc(p.excerpt)}</p>` : ""}<p style="margin:0"><a href="${p.url}" style="display:inline-block;background:#18181b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">${esc(t("post.read"))}</a></p>`,
            `${esc(t("post.why", { name: nm }))}<br><a href="${unsubUrl(sub)}" style="color:#71717a">${esc(t("post.unsub"))}</a> · ${esc(SITE_URL)}`, nm, LANG_TAG[lang]),
          s, sub);
        return true;
      } catch (e) { console.error("mail", (e as Error).name); return false; }
    }))).filter(Boolean).length;
    const wait = 1000 - (Date.now() - t0);
    if (wait > 0) await new Promise((ok) => setTimeout(ok, wait));
  }
  return { sent, next: r.LastEvaluatedKey };
}

/** 관리 화면의 시험 메일(관리자 자신의 주소로) */
export async function sendTest(to: string): Promise<void> {
  const s = await getMailSettings();
  const nm = (await getSite()).name;
  const [t, lang] = await Promise.all([getT("mail"), getLang()]);
  await send(to, t("test.subject", { name: nm }), t("test.ok"), layout(`<h1 style="font-size:20px;margin:0 0 12px">${esc(t("test.title"))}</h1><p style="margin:0">${esc(t("test.body"))}</p>`, esc(SITE_URL), nm, LANG_TAG[lang]), s);
}
