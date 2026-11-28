import "server-only";
import { GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { getCategories, getPosts } from "./db";
import { catRules } from "./access";
import { broadcastPage } from "./push";
import { mailPage } from "./mail";
import { SITE_URL } from "@/site";
import { getT } from "@/i18n/server";

/* 새 글 알림 돌리기(5분마다 예약 작업이 부른다).
   SITE/BCAST { since, queue: [{ slug, stage: push|mail, cursor }] }
   - since: 이 기능이 처음 돈 시각. 그 전에 공개된 글은 보내지 않는다(켜자마자 옛 글이 쏟아지지 않게)
   - 새로 공개된 글(예약 글이 공개 시각에 이른 것 포함)은 글 항목에 broadcastAt을 적고 줄에 넣는다(한 번만)
   - 한 번에 20초까지 보내고, 못 다 보낸 곳은 다음 차례에 이어서 보낸다 */
type Job = { slug: string; title: string; excerpt: string; image?: string; stage: "push" | "mail"; cursor?: Record<string, unknown> };
type State = { since: string; queue: Job[] };

export async function runBroadcast(budgetMs = 20_000): Promise<{ queued: number; push: number; mail: number; left: number }> {
  const t = await getT("public");
  const t0 = Date.now();
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "BCAST" } }));
  const st: State = r.Item ? { since: r.Item.since, queue: r.Item.queue ?? [] } : { since: new Date().toISOString(), queue: [] };
  let queued = 0;
  const cats = await getCategories();
  // 회원 전용 카테고리 글은 알리지 않는다(누구나 받는 알림이라서)
  const posts = (await getPosts("latest", cats)).filter((p) => p.publishedAt > st.since && !(p as { broadcastAt?: string }).broadcastAt && catRules(p.category, cats).read === "all");
  for (const p of posts.reverse()) {
    try {
      await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `POST#${p.slug}`, SK: "META" }, UpdateExpression: "SET broadcastAt = :n", ConditionExpression: "attribute_exists(PK) AND attribute_not_exists(broadcastAt)", ExpressionAttributeValues: { ":n": new Date().toISOString() } }));
      st.queue.push({ slug: p.slug, title: p.title, excerpt: p.excerpt, image: p.cover ? `${SITE_URL}/${p.cover.key}/1280.webp` : undefined, stage: "push" });
      queued++;
    } catch { /* 다른 차례가 이미 넣었다 */ }
  }
  let push = 0, mail = 0;
  while (st.queue.length && Date.now() - t0 < budgetMs) {
    const j = st.queue[0];
    const url = `${SITE_URL}/posts/${j.slug}`;
    if (j.stage === "push") {
      const o = await broadcastPage({ title: j.title, body: j.excerpt || t("broadcast.aNewPostIs"), url, tag: `post-${j.slug}` }, j.cursor);
      push += o.sent;
      if (o.next) j.cursor = o.next; else { j.stage = "mail"; j.cursor = undefined; }
    } else {
      const o = await mailPage({ title: j.title, excerpt: j.excerpt, url, image: j.image }, j.cursor);
      mail += o.sent;
      if (o.next) j.cursor = o.next; else st.queue.shift();
    }
  }
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "BCAST", since: st.since, queue: st.queue } }));
  return { queued, push, mail, left: st.queue.length };
}
