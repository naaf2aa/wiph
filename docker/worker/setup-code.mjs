// 설치 코드: 첫 관리자를 만드는 일회용 코드(원클릭 설치의 배포 도우미와 같은 방식, SITE/SETUP 에 해시만 둔다).
//  - 컨테이너가 처음 뜰 때 만들어 로그에 한 번 보여 준다: docker compose logs app | grep -A1 "Setup code"
//  - 잃어버렸을 때(아직 아무도 관리자가 아니면): docker compose exec app node worker/setup-code.mjs
import { createHash, randomInt } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE = process.env.TABLE_NAME;
const KEY = { PK: "SITE", SK: "SETUP" };

async function issue() {
  const raw = Array.from({ length: 12 }, () => ALPHA[randomInt(ALPHA.length)]).join("");
  await db.send(new PutCommand({ TableName: TABLE, Item: { ...KEY, codeHash: createHash("sha256").update(raw).digest("base64url"), createdAt: new Date().toISOString() } }));
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
}
const show = (code) => console.log(`\n[start] ─────────────────────────────────────────────\n[start] 설치 코드 / Setup code: ${code}\n[start] ${process.env.SITE_URL ?? ""}/login 에서 이 코드로 첫 관리자를 만드세요 (use it at /login to create the first admin)\n[start] ─────────────────────────────────────────────\n`);

/** 처음 뜰 때: 설치 코드가 아직 없으면 만든다 */
export async function ensureSetupCode() {
  const it = (await db.send(new GetCommand({ TableName: TABLE, Key: KEY }))).Item;
  if (!it?.codeHash) show(await issue());
}

// 직접 실행: 새 코드(이미 쓴 코드는 다시 만들지 않는다)
if (import.meta.url === `file://${process.argv[1]}`) {
  const it = (await db.send(new GetCommand({ TableName: TABLE, Key: KEY }))).Item;
  if (it?.usedAt) { console.error("이미 관리자가 만들어졌어요. 관리자 계정으로 로그인하세요. (The setup code was already used.)"); process.exit(1); }
  show(await issue());
}
