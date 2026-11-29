// 첫 실행: AWS(Terraform)가 만드는 것과 같은 테이블을 만든다. 이미 있으면 그대로 둔다.
import { CreateTableCommand, DescribeTableCommand, DescribeTimeToLiveCommand, DynamoDBClient, UpdateTimeToLiveCommand } from "@aws-sdk/client-dynamodb";

const db = new DynamoDBClient({});
const TABLE = process.env.TABLE_NAME;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function ensureTable() {
  if (!TABLE) throw new Error("TABLE_NAME is not set");
  // DB가 막 뜬 참일 수 있어 1분까지 기다린다
  for (let i = 0; ; i++) {
    try { await db.send(new DescribeTableCommand({ TableName: TABLE })); break; }
    catch (e) {
      if (e?.name === "ResourceNotFoundException") {
        console.log(`[start] creating table ${TABLE}`);
        await db.send(new CreateTableCommand({
          TableName: TABLE, BillingMode: "PAY_PER_REQUEST",
          AttributeDefinitions: ["PK", "SK", "GSI1PK", "GSI1SK"].map((n) => ({ AttributeName: n, AttributeType: "S" })),
          KeySchema: [{ AttributeName: "PK", KeyType: "HASH" }, { AttributeName: "SK", KeyType: "RANGE" }],
          GlobalSecondaryIndexes: [{ IndexName: "GSI1", Projection: { ProjectionType: "ALL" }, KeySchema: [{ AttributeName: "GSI1PK", KeyType: "HASH" }, { AttributeName: "GSI1SK", KeyType: "RANGE" }] }],
        }));
        break;
      }
      if (i >= 30) throw e;
      console.log(`[start] waiting for database (${e?.name ?? e})`);
      await sleep(2000);
    }
  }
  for (let i = 0; i < 60; i++) {
    const d = await db.send(new DescribeTableCommand({ TableName: TABLE }));
    if (d.Table?.TableStatus === "ACTIVE" && (d.Table.GlobalSecondaryIndexes ?? []).every((g) => g.IndexStatus === "ACTIVE")) break;
    await sleep(1000);
  }
  const ttl = await db.send(new DescribeTimeToLiveCommand({ TableName: TABLE }));
  if (ttl.TimeToLiveDescription?.TimeToLiveStatus !== "ENABLED") await db.send(new UpdateTimeToLiveCommand({ TableName: TABLE, TimeToLiveSpecification: { AttributeName: "ttl", Enabled: true } })).catch((e) => console.log("[start] ttl", e?.name));
}
