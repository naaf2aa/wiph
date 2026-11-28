import "server-only";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { DecryptCommand, EncryptCommand, KMSClient } from "@aws-sdk/client-kms";

export const TABLE = process.env.TABLE_NAME ?? "";
export const SITE_URL = process.env.SITE_URL || "http://localhost:3000";
/** Lambda가 자기 리전을 AWS_REGION으로 넣어 준다. 로컬 개발은 기본값. */
export const REGION = process.env.AWS_REGION ?? "ap-northeast-2";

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
  const c = cache.get(name);
  if (c && Date.now() - c.at < 300_000) return c.v;
  const r = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: decrypt }));
  const v = r.Parameter?.Value ?? "";
  cache.set(name, { v, at: Date.now() });
  return v;
}

const kms = new KMSClient({ region: REGION });
export async function encryptFor(user: string, plain: string): Promise<string> {
  const r = await kms.send(new EncryptCommand({ KeyId: process.env.OTP_KMS_KEY_ID, Plaintext: Buffer.from(plain), EncryptionContext: { user } }));
  return Buffer.from(r.CiphertextBlob!).toString("base64");
}
export async function decryptFor(user: string, cipher: string): Promise<string> {
  const r = await kms.send(new DecryptCommand({ CiphertextBlob: Buffer.from(cipher, "base64"), EncryptionContext: { user } }));
  return Buffer.from(r.Plaintext!).toString();
}
