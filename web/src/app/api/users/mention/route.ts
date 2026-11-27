import { NextResponse } from "next/server";
import { GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "@/lib/aws";
import { currentUser } from "@/lib/auth/session";

// @닉네임 후보 찾기(로그인한 회원만). 4글자부터 앞부분이 같은 닉네임 8개, 2~3글자는 정확히 같은 닉네임만.
export async function GET(req: Request) {
  const c = await currentUser();
  if (!c) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().toLowerCase();
  if (!/^[가-힣a-z0-9_]{2,12}$/.test(q)) return NextResponse.json({ nicks: [] });
  if (q.length < 4) {
    const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `NICK#${q}`, SK: "META" } }));
    return NextResponse.json({ nicks: r.Item?.nick ? [String(r.Item.nick)] : [] });
  }
  const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p AND begins_with(GSI1SK, :q)", ExpressionAttributeValues: { ":p": `NICKIDX#${q[0]}`, ":q": q }, Limit: 8 }));
  return NextResponse.json({ nicks: (r.Items ?? []).map((i) => String(i.nick ?? i.GSI1SK)) });
}
