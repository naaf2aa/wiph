import { redirect } from "next/navigation";
import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { SubscribersAdmin } from "@/components/admin/SubscribersAdmin";
import { currentUser } from "@/lib/auth/session";
import { ddb, TABLE } from "@/lib/aws";
import { countSubs, DOMAIN, getMailSettings, mailStatus } from "@/lib/mail";
import { isOneClick } from "@/lib/deploy";
import { DOCKER } from "@/lib/aws";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminSubscribers.subscriptions") };
}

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
  const t = await getT("admin");
  const me = await currentUser();
  if (me?.user.grade !== "admin") redirect("/admin");
  const [s, status, mails, pushes] = await Promise.all([getMailSettings(), mailStatus(), countSubs().catch(() => 0), pushCount().catch(() => 0)]);
  return (
    <>
      <h1>{t("adminSubscribers.subscriptions")}</h1>
      <p className="lead">{t(DOCKER ? "adminSubscribers.whenANewBlogDocker" : "adminSubscribers.whenANewBlog")}</p>
      <SubscribersAdmin init={{ on: !!s.on, from: s.from ?? "noreply" }} status={status} domain={DOMAIN} counts={{ mails, pushes }} adminEmail={me.user.email} oneClick={isOneClick()} docker={DOCKER} />
    </>
  );
}
