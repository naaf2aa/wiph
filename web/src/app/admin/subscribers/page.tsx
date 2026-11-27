import { redirect } from "next/navigation";
import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { SubscribersAdmin } from "@/components/admin/SubscribersAdmin";
import { currentUser } from "@/lib/auth/session";
import { ddb, TABLE } from "@/lib/aws";
import { countSubs, DOMAIN, getMailSettings, mailStatus } from "@/lib/mail";
import { isOneClick } from "@/lib/deploy";

export const metadata = { title: "구독" };

async function pushCount(): Promise<number> {
  if (!TABLE) return 0;
  let n = 0, start: Record<string, unknown> | undefined;
  do {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "PUSHSUBS" }, Select: "COUNT", ExclusiveStartKey: start }));
    n += r.Count ?? 0; start = r.LastEvaluatedKey;
  } while (start);
  return n;
}

export default async function AdminSubscribers() {
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const [s, status, mails, pushes] = await Promise.all([getMailSettings(), mailStatus(), countSubs().catch(() => 0), pushCount().catch(() => 0)]);
  return (
    <>
      <h1>구독</h1>
      <p className="lead">새 블로그 글이 공개되면 5분 안에 구독자에게 알려요. 웹 푸시는 바로 쓸 수 있고, 이메일은 AWS 메일 발송 승인을 받은 뒤 켜요. 게시판 글은 보내지 않아요. 이 기능을 켜기 전에 공개된 글도 보내지 않아요.</p>
      <SubscribersAdmin init={{ on: !!s.on, from: s.from ?? "noreply" }} status={status} domain={DOMAIN} counts={{ mails, pushes }} adminEmail={me.user.email} oneClick={isOneClick()} />
    </>
  );
}
