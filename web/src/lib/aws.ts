import "server-only";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { DecryptCommand, EncryptCommand, KMSClient } from "@aws-sdk/client-kms";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const TABLE = process.env.TABLE_NAME ?? "";
export const SITE_URL = process.env.SITE_URL || "http://localhost:3000";
/** Lambda가 자기 리전을 AWS_REGION으로 넣어 준다. 로컬 개발은 기본값. */
export const REGION = process.env.AWS_REGION ?? "ap-northeast-2";

/* 도커 설치(실험판): AWS 대신 같은 Compose 안의 호환 서비스를 쓴다.
   - DB(ExtendDB)·저장소(Garage) 주소는 AWS_ENDPOINT_URL_DYNAMODB / AWS_ENDPOINT_URL_S3 환경 변수로 SDK가 알아서 따른다(코드는 그대로).
   - KMS 대신 WIPH_SECRET_KEY(32바이트, base64)로 같은 자리에서 암호화한다.
   - SSM 대신 환경 변수: 이름이 "env:"로 시작하는 값은 그 환경 변수를 읽는다.
   - 사진 변환·AI 작업은 Lambda 대신 같은 컨테이너의 작업 도우미(docker/worker.mjs)가 한다. */
export const DOCKER = process.env.WIPH_RUNTIME === "docker";
const WORKER_URL = process.env.WIPH_WORKER_URL || "http://127.0.0.1:3001";
/** 작업 도우미에게 일을 맡긴다(기다리지 않음). 도커가 아니면 아무것도 안 한다(AWS는 S3 알림·DynamoDB 스트림이 깨운다). */
export async function kickWorker(job: "image" | "ai", body: Record<string, unknown>): Promise<void> {
  if (!DOCKER) return;
  await fetch(`${WORKER_URL}/${job}`, { method: "POST", headers: { "content-type": "application/json", "x-cron-key": process.env.CRON_KEY ?? "" }, body: JSON.stringify(body), signal: AbortSignal.timeout(3000) }).catch((e) => console.error("worker", job, (e as Error).message));
}
/** 브라우저가 바로 올리는 미리 서명 주소: 도커에서는 Caddy가 /_s3/ 로 저장소를 내보인다(같은 출처라 CORS가 필요 없다). */
export function publicUploadUrl(url: string, bucket: string): string {
  if (!DOCKER) return url;
  return `${SITE_URL.replace(/\/$/, "")}/_s3/${bucket}/`;
}

let _doc: DynamoDBDocumentClient | null = null;
export function ddb(): DynamoDBDocumentClient {
  if (!TABLE) throw new Error("TABLE_NAME이 없어요. 로그인 기능은 DynamoDB가 있어야 동작해요."); // 개발용 i18n-ok
  _doc ??= DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }), { marshallOptions: { removeUndefinedValues: true } });
  return _doc;
}

// SSM 값은 Lambda가 살아 있는 동안 기억해 둔다(5분).
const ssm = new SSMClient({ region: REGION });
const cache = new Map<string, { v: string; at: number }>();
export async function param(name: string, decrypt = false): Promise<string> {
  if (name.startsWith("env:")) return process.env[name.slice(4)] ?? "";
  const c = cache.get(name);
  if (c && Date.now() - c.at < 300_000) return c.v;
  const r = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: decrypt }));
  const v = r.Parameter?.Value ?? "";
  cache.set(name, { v, at: Date.now() });
  return v;
}

const kms = new KMSClient({ region: REGION });
// 도커: AES-256-GCM. 맥락(user)을 추가 인증 데이터로 묶어 KMS의 EncryptionContext와 같은 뜻을 낸다. 앞에 "lk1:"을 붙여 KMS 값과 구별한다.
function localKey(): Buffer {
  const k = Buffer.from(process.env.WIPH_SECRET_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("WIPH_SECRET_KEY must be 32 bytes (base64)"); // 설치 오류(운영자용) i18n-ok
  return k;
}
export async function encryptFor(user: string, plain: string): Promise<string> {
  if (DOCKER) {
    const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", localKey(), iv);
    c.setAAD(Buffer.from(user));
    const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
    return "lk1:" + Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
  }
  const r = await kms.send(new EncryptCommand({ KeyId: process.env.OTP_KMS_KEY_ID, Plaintext: Buffer.from(plain), EncryptionContext: { user } }));
  return Buffer.from(r.CiphertextBlob!).toString("base64");
}
export async function decryptFor(user: string, cipher: string): Promise<string> {
  if (cipher.startsWith("lk1:")) {
    const b = Buffer.from(cipher.slice(4), "base64"), d = createDecipheriv("aes-256-gcm", localKey(), b.subarray(0, 12));
    d.setAAD(Buffer.from(user)); d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  }
  const r = await kms.send(new DecryptCommand({ CiphertextBlob: Buffer.from(cipher, "base64"), EncryptionContext: { user } }));
  return Buffer.from(r.Plaintext!).toString();
}
