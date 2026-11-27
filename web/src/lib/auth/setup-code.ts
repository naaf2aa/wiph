import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { GetCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "../aws";

/* 설치 코드: 원클릭 설치(CloudFormation)가 만든 일회용 코드. SITE/SETUP { codeHash, createdAt, usedAt? }
   관리자가 아직 없을 때만 쓸 수 있고, 이 코드로 패스키 가입한 첫 사람이 관리자가 된다. 쓰면 바로 닫힌다. */
const hash = (c: string) => createHash("sha256").update(c.replace(/[^A-Z0-9]/gi, "").toUpperCase()).digest();

async function hasAdmin(): Promise<boolean> {
  let k: Record<string, unknown> | undefined;
  do {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", FilterExpression: "grade = :a", ExpressionAttributeValues: { ":p": "USERS", ":a": "admin" }, ProjectionExpression: "PK", ExclusiveStartKey: k }));
    if (r.Items?.length) return true;
    k = r.LastEvaluatedKey;
  } while (k);
  return false;
}

/** 설치 코드로 첫 관리자를 만들 수 있는 상태인지 */
export async function setupPending(): Promise<boolean> {
  if (!TABLE) return false;
  const it = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "SETUP" } }))).Item;
  return !!it?.codeHash && !it.usedAt && !(await hasAdmin());
}

export async function setupCodeOk(code: string): Promise<boolean> {
  const it = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "SETUP" } }))).Item;
  if (!it?.codeHash || it.usedAt) return false;
  const a = Buffer.from(String(it.codeHash), "base64url"), b = hash(code);
  return a.length === b.length && timingSafeEqual(a, b) && !(await hasAdmin());
}

/** 코드를 닫는다. 동시에 두 사람이 써도 한 사람만 성공한다 */
export async function claimSetup(sub: string): Promise<boolean> {
  try {
    await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "SETUP" }, UpdateExpression: "SET usedAt = :t, usedBy = :s", ConditionExpression: "attribute_exists(codeHash) AND attribute_not_exists(usedAt)", ExpressionAttributeValues: { ":t": new Date().toISOString(), ":s": sub } }));
    return true;
  } catch { return false; }
}
