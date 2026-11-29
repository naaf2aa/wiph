import "server-only";
import { randomBytes } from "node:crypto";
import { DeleteCommand, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, decryptFor, encryptFor, kickWorker, TABLE } from "./aws";
import type { Grade } from "./auth/users";
import { getLang, getT } from "@/i18n/server";

/* AI 글쓰기 연결과 작업.
   - 연결: 회원마다 자기 API 키를 넣는다. USER#<sub>/AI { provider, model, keyEnc(KMS 암호문), keyHint(끝 4자리) }.
     키 원문은 화면에 다시 보여 주지 않는다. 사용 요금은 그 키의 계정으로 나간다.
     예전 사이트 공용 설정(SITE/AI)은 관리자에게만 대신 쓰인다(자기 키를 넣으면 그쪽이 먼저).
   - 작업: AIJOB#<번호>/META 를 넣으면 DynamoDB 스트림이 AI Lambda(infra/ai)를 깨운다. 하루 뒤 자동 삭제.
     작업에는 어느 키를 쓸지(keyPK/keySK)를 서버가 정해 적고, Lambda는 그 키만 푼다. */
export type AiProvider = "claude" | "openai" | "gemini";
export const AI_PROVIDERS: Record<AiProvider, { name: string; defaultModel: string; keyUrl: string }> = {
  claude: { name: "Claude (Anthropic)", defaultModel: "claude-opus-5-5", keyUrl: "https://console.anthropic.com/settings/keys" },
  openai: { name: "ChatGPT (OpenAI)", defaultModel: "gpt-5", keyUrl: "https://platform.openai.com/api-keys" },
  gemini: { name: "Gemini (Google)", defaultModel: "gemini-2.5-pro", keyUrl: "https://aistudio.google.com/apikey" },
};
export type AiConfig = { provider: AiProvider; model: string; keyHint?: string; shared?: boolean };
const CTX = "ai-api-key"; // KMS 암호화 문맥(AI Lambda와 같아야 한다)
type Ref = { PK: string; SK: string };
const mine = (sub: string): Ref => ({ PK: `USER#${sub}`, SK: "AI" });
const SITE_REF: Ref = { PK: "SITE", SK: "AI" };

async function read(ref: Ref) {
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: ref }));
  return r.Item?.keyEnc ? r.Item : null;
}

/** 이 회원이 쓸 연결: 자기 키, 없으면(관리자만) 사이트 공용 키 */
export async function resolveAi(sub: string, grade: Grade): Promise<{ ref: Ref; cfg: AiConfig } | null> {
  if (!TABLE) return null;
  const own = await read(mine(sub));
  if (own) return { ref: mine(sub), cfg: { provider: own.provider, model: own.model, keyHint: own.keyHint } };
  if (grade !== "admin") return null;
  const site = await read(SITE_REF);
  return site ? { ref: SITE_REF, cfg: { provider: site.provider, model: site.model, keyHint: site.keyHint, shared: true } } : null;
}

export async function saveMyAi(sub: string, provider: AiProvider, model: string, key?: string): Promise<void> {
  if (key) {
    const keyEnc = await encryptFor(CTX, key);
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { ...mine(sub), provider, model, keyEnc, keyHint: key.slice(-4), at: new Date().toISOString() } }));
  } else {
    await ddb().send(new UpdateCommand({ TableName: TABLE, Key: mine(sub), ConditionExpression: "attribute_exists(keyEnc)", UpdateExpression: "SET provider = :p, model = :m", ExpressionAttributeValues: { ":p": provider, ":m": model } }));
  }
}
export async function hasOwnAi(sub: string): Promise<boolean> { return !!(TABLE && (await read(mine(sub)))); }
export async function removeMyAi(sub: string): Promise<void> {
  await ddb().send(new DeleteCommand({ TableName: TABLE, Key: mine(sub) }));
}
/** 탈퇴할 때 키도 지운다 */
export const forgetAi = removeMyAi;

/** 저장된 키가 풀리는지만 확인한다(원문은 돌려주지 않는다) */
export async function aiKeyWorks(sub: string): Promise<boolean> {
  const it = await read(mine(sub));
  if (!it) return false;
  try { return !!(await decryptFor(CTX, it.keyEnc)); } catch { return false; }
}

export type AiMode = "draft" | "continue" | "polish" | "work" | "part" | "comment" | "manage" | "bot";
export type AiJob = { status: "pending" | "done" | "error"; text?: string; error?: string; truncated?: boolean };

/** 한 사람이 동시에 돌릴 수 있는 작업은 하나. 한 시간에 30번까지(키 주인의 요금과 서버 부담을 함께 막는다). */
const PER_HOUR = 30;
export async function createAiJob(by: string, ref: Ref, j: { mode: AiMode; prompt?: string; context?: string; title?: string; work?: string; draft?: string; kind?: string; file?: string }): Promise<string | { error: string }> {
  const t = await getT("public");
  const now = Date.now(), hour = Math.floor(now / 3600000);
  try {
    await ddb().send(new UpdateCommand({
      TableName: TABLE, Key: { PK: `USER#${by}`, SK: `AIRATE#${hour}` },
      UpdateExpression: "ADD n :one SET #ttl = :ttl", ConditionExpression: "attribute_not_exists(n) OR n < :max",
      ExpressionAttributeNames: { "#ttl": "ttl" }, ExpressionAttributeValues: { ":one": 1, ":max": PER_HOUR, ":ttl": Math.floor(now / 1000) + 7200 },
    }));
  } catch { return { error: t("ai.aiCanBeUsed", { PER_HOUR }) }; }
  const id = randomBytes(12).toString("hex");
  const lang = await getLang(); // AI 함수가 결과를 사이트 언어로 쓴다
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `AIJOB#${id}`, SK: "META", status: "pending", by, keyPK: ref.PK, keySK: ref.SK, lang, ...j, at: new Date(now).toISOString(), ttl: Math.floor(now / 1000) + 86400 } }));
  await kickWorker("ai", { id }); // 도커: 스트림 대신 작업 도우미에게 바로 맡긴다
  return id;
}

export async function getAiJob(id: string, by: string): Promise<AiJob | null> {
  if (!/^[0-9a-f]{24}$/.test(id)) return null;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `AIJOB#${id}`, SK: "META" } }));
  if (!r.Item || r.Item.by !== by) return null;
  return { status: r.Item.status, text: r.Item.text, error: r.Item.error, truncated: r.Item.truncated };
}

/** 가설 검증용 집계(내용 없이 숫자만). 익명 사용량 보내기에 같이 실린다. */
export async function countAi(field: string, n = 1): Promise<void> {
  if (!TABLE || !/^[a-z][a-zA-Z]{1,30}$/.test(field)) return;
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "AICOUNT" }, UpdateExpression: "ADD #f :n", ExpressionAttributeNames: { "#f": field }, ExpressionAttributeValues: { ":n": n } })).catch(() => {});
}
export async function aiCounts(): Promise<Record<string, number>> {
  if (!TABLE) return {};
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "AICOUNT" } }));
  const { PK: _p, SK: _s, ...rest } = (r.Item ?? {}) as Record<string, unknown>;
  void _p; void _s;
  return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v === "number")) as Record<string, number>;
}
