import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import type { Grade } from "./auth/users";
import { catRules, boardRules } from "./access";
import { createAiJob, getAiJob, resolveAi } from "./ai";
import { bumpCmts, getBoards } from "./boards";
import { addComment, commentAnchor, deleteComment, listComments } from "./comments";
import { getCategories, getPosts } from "./db";
import { notify } from "./notify";
import { getLang, getT } from "@/i18n/server";

/* AI 회원(관리 > 회원 > AI 회원). 관리자가 만들고 지우는, 늘 "AI 회원" 표시가 붙는 회원.
   - 성향: positive(공감), question(질문), critic(비판적 독자). 관리자 AI 키로 댓글을 쓴다
   - 할 수 있는 것: 권한 탭에서 "AI 회원 댓글"을 켠 곳의 공개 글에 댓글만. 추천·반응·투표·쪽지·신고는 못 한다(세션이 없다)
   - 글이 공개되고 6~12시간 사이 무작위 시각에, 글 하나에 정한 수까지만 단다. 할 말이 없으면 달지 않는다
   - 숫자를 부풀리지 않는다: 자동 승급 댓글 수, 조회수에 들어가지 않는다
   저장: USER#bot-<id>/META { …, bot: { persona, active } }, 처리 기록 BOTRUN#<글 열쇠>/<봇 sub>, 단 댓글 USER#<봇>/BOTC#<글 열쇠>|<댓글 SK>
   설정: SITE/BOTS { on, owner(키를 쓸 관리자), since, perPost, perDay } */
export type Persona = "positive" | "question" | "critic";
/** 성향 id. 화면 이름·설명은 사전 admin persona.<id> */
export const PERSONAS: Persona[] = ["positive", "question", "critic"];
export type BotSettings = { on: boolean; owner?: string; since?: string; perPost: number; perDay: number };
export type Bot = { sub: string; nick: string; grade: Grade; persona: Persona; active: boolean; joined: string; comments: number };
const DEFAULT: BotSettings = { on: false, perPost: 2, perDay: 20 };
const H = 3600_000;

export async function getBotSettings(): Promise<BotSettings> {
  if (!TABLE) return DEFAULT;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "BOTS" } }));
  return { ...DEFAULT, ...((r.Item ?? {}) as Partial<BotSettings>) };
}
export async function saveBotSettings(s: BotSettings): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "BOTS", ...s } }));
}

export async function listBots(): Promise<Bot[]> {
  if (!TABLE) return [];
  const out: Bot[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", FilterExpression: "attribute_exists(bot)", ExpressionAttributeValues: { ":p": "USERS" }, ExclusiveStartKey: start }));
    for (const u of r.Items ?? []) if (!u.withdrawnAt) out.push({ sub: u.sub, nick: u.nick, grade: u.grade, persona: u.bot.persona, active: !!u.bot.active, joined: u.joined, comments: Number(u.bot.comments ?? 0) });
    start = r.LastEvaluatedKey;
  } while (start);
  return out.sort((a, b) => a.joined.localeCompare(b.joined));
}

/* 사람 이름처럼 보이지 않는 이름: 성격 + 동물(예: 궁금한수달). 닉네임 규칙(2~12자, 한글·영문·숫자)에 맞는다 */
/* 이름 재료는 사이트 언어마다(이름이라 사전이 아니라 여기 둔다) */
const NAME_PARTS: Record<string, { adj: Record<Persona, string[]>; animal: string[]; join: string }> = {
  ko: {
    adj: {
      positive: ["다정한", "반가운", "환한", "따뜻한", "씩씩한", "포근한"], // i18n-ok
      question: ["궁금한", "호기심", "갸웃한", "알고픈", "꼬치꼬치", "물음표"], // i18n-ok
      critic: ["꼼꼼한", "날카로운", "차분한", "냉철한", "곰곰한", "따져보는"], // i18n-ok
    },
    animal: ["수달", "부엉이", "여우", "고래", "다람쥐", "두루미", "판다", "고슴도치", "펭귄", "너구리", "올빼미", "해달"], // i18n-ok
    join: "",
  },
  en: {
    adj: { positive: ["Kind", "Sunny", "Warm", "Cheery", "Gentle", "Bright"], question: ["Curious", "Wonder", "Nosy", "Puzzled", "Asking", "Quizzy"], critic: ["Careful", "Sharp", "Calm", "Cool", "Thinking", "Picky"] },
    animal: ["Otter", "Owl", "Fox", "Whale", "Squirrel", "Crane", "Panda", "Hedgehog", "Penguin", "Raccoon", "Badger", "Seal"],
    join: "",
  },
  zh: {
    adj: { positive: ["温暖的", "开朗的", "友善的", "阳光的", "热心的", "温和的"], question: ["好奇的", "爱问的", "求知的", "疑惑的", "探索的", "提问的"], critic: ["细心的", "冷静的", "严谨的", "敏锐的", "较真的", "沉稳的"] },
    animal: ["水獭", "猫头鹰", "狐狸", "鲸鱼", "松鼠", "仙鹤", "熊猫", "刺猬", "企鹅", "浣熊", "海豹", "海獭"],
    join: "",
  },
  ja: {
    adj: { positive: ["やさしい", "あかるい", "ほがらか", "あたたか", "げんきな", "にこにこ"], question: ["ふしぎな", "しりたい", "なぜなぜ", "わくわく", "きょろきょろ", "はてな"], critic: ["しんちょう", "れいせい", "きびしい", "じっくり", "するどい", "まじめな"] },
    animal: ["カワウソ", "フクロウ", "キツネ", "クジラ", "リス", "ツル", "パンダ", "ハリネズミ", "ペンギン", "タヌキ", "ミミズク", "ラッコ"],
    join: "",
  },
  fr: {
    adj: { positive: ["Doux", "Jovial", "Chaleur", "Radieux", "Gentil", "Serein"], question: ["Curieux", "Pourquoi", "Fureteur", "Songeur", "Questeur", "Intrigue"], critic: ["Precis", "Calme", "Lucide", "Rigueur", "Pointu", "Sobre"] },
    animal: ["Loutre", "Hibou", "Renard", "Baleine", "Ecureuil", "Grue", "Panda", "Herisson", "Pingouin", "Raton", "Phoque", "Blaireau"],
    join: "",
  },
  es: {
    adj: { positive: ["Dulce", "Alegre", "Calido", "Radiante", "Amable", "Sereno"], question: ["Curioso", "Porque", "Inquieto", "Pensante", "Preguntón", "Atento"], critic: ["Preciso", "Calmo", "Lucido", "Riguroso", "Agudo", "Sobrio"] },
    animal: ["Nutria", "Buho", "Zorro", "Ballena", "Ardilla", "Grulla", "Panda", "Erizo", "Pinguino", "Mapache", "Foca", "Tejon"],
    join: "",
  },
};
export async function createBot(persona: Persona, grade: Grade): Promise<Bot> {
  const parts = NAME_PARTS[await getLang()] ?? NAME_PARTS.ko;
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  for (let i = 0; i < 40; i++) {
    const nick = `${pick(parts.adj[persona])}${parts.join}${pick(parts.animal)}`;
    if (nick.length > 12) continue; // 닉네임은 12자까지
    const lower = nick.toLowerCase(), sub = `bot-${randomBytes(6).toString("hex")}`, joined = new Date().toISOString();
    try {
      await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `NICK#${lower}`, SK: "META", sub, nick, GSI1PK: `NICKIDX#${lower[0]}`, GSI1SK: lower }, ConditionExpression: "attribute_not_exists(PK)" }));
    } catch { continue; }
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `USER#${sub}`, SK: "META", GSI1PK: "USERS", GSI1SK: joined, sub, email: "", nick, grade, joined, otp: true, otpDue: "2099-12-31", bot: { persona, active: true, comments: 0 } } }));
    return { sub, nick, grade, persona, active: true, joined, comments: 0 };
  }
  throw new Error((await getT("admin"))("bots.nameFail"));
}
export async function updateBot(sub: string, f: { persona?: Persona; active?: boolean; grade?: Grade }): Promise<void> {
  const sets: string[] = [], vals: Record<string, unknown> = {};
  if (f.persona) { sets.push("bot.persona = :p"); vals[":p"] = f.persona; }
  if (f.active !== undefined) { sets.push("bot.active = :a"); vals[":a"] = f.active; }
  if (f.grade) { sets.push("grade = :g"); vals[":g"] = f.grade; }
  if (!sets.length) return;
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `USER#${sub}`, SK: "META" }, UpdateExpression: `SET ${sets.join(", ")}`, ConditionExpression: "attribute_exists(bot)", ExpressionAttributeValues: vals }));
}
/** 탈퇴: 댓글을 함께 지우거나("탈퇴한 AI 회원"으로 남기거나) */
export async function removeBot(sub: string, dropComments: boolean): Promise<number> {
  const u = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `USER#${sub}`, SK: "META" } }))).Item;
  if (!u?.bot) throw new Error((await getT("admin"))("apiAdminBots.couldntFindTheAi"));
  let n = 0;
  if (dropComments) {
    const r = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": `USER#${sub}`, ":s": "BOTC#" } }));
    for (const i of r.Items ?? []) {
      const [pk, sk] = String(i.SK).slice(5).split("|");
      const d = await deleteComment(pk, sk).catch(() => 0);
      const m = /^BPOST#([^#]+)#(\d+)$/.exec(pk);
      if (m && d) await bumpCmts(m[1], Number(m[2]), -d);
      await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `USER#${sub}`, SK: String(i.SK) } }));
      n += d;
    }
  }
  await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `USER#${sub}`, SK: "META" }, UpdateExpression: "SET withdrawnAt = :w, bot.active = :f", ExpressionAttributeValues: { ":w": new Date().toISOString(), ":f": false } }));
  if (u.nick) await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `NICK#${String(u.nick).toLowerCase()}`, SK: "META" } }));
  return n;
}

const hash = (s: string) => parseInt(createHash("sha1").update(s).digest("hex").slice(0, 8), 16);

/** 30분마다(예약 작업): 끝난 작업의 댓글을 달고, 때가 된 글에 새 작업을 맡긴다 */
export async function runBots(): Promise<{ posted: number; queued: number; skipped: number }> {
  const s = await getBotSettings();
  let posted = 0, queued = 0, skipped = 0;
  // 1. 끝난 작업 → 댓글 달기
  const pend = await ddb().send(new QueryCommand({ TableName: TABLE, IndexName: "GSI1", KeyConditionExpression: "GSI1PK = :p", ExpressionAttributeValues: { ":p": "BOTPENDING" } }));
  for (const it of pend.Items ?? []) {
    const job = await getAiJob(String(it.job), String(it.owner));
    const key = { PK: String(it.PK), SK: String(it.SK) };
    const close = (status: string, extra: Record<string, unknown> = {}) => ddb().send(new UpdateCommand({ TableName: TABLE, Key: key, UpdateExpression: `SET #s = :s${Object.keys(extra).map((k, i) => `, #e${i} = :e${i}`).join("")} REMOVE GSI1PK, GSI1SK`, ExpressionAttributeNames: { "#s": "status", ...Object.fromEntries(Object.keys(extra).map((k, i) => [`#e${i}`, k])) }, ExpressionAttributeValues: { ":s": status, ...Object.fromEntries(Object.values(extra).map((v, i) => [`:e${i}`, v])) } }));
    if (!job) { await close("lost"); continue; }
    if (job.status === "pending") continue;
    const text = (job.text ?? "").trim();
    if (job.status === "error" || !text || /^SKIP\b/i.test(text)) { await close(job.status === "error" ? "error" : "skip"); skipped++; continue; }
    const pk = String(it.PK).slice(7), bot = String(it.SK);
    const u = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `USER#${bot}`, SK: "META" } }))).Item;
    if (!u?.bot?.active || u.withdrawnAt) { await close("skip"); skipped++; continue; }
    const sk = await addComment(pk, bot, text.slice(0, 1000));
    const m = /^BPOST#([^#]+)#(\d+)$/.exec(pk);
    if (m) await bumpCmts(m[1], Number(m[2]), 1);
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `USER#${bot}`, SK: `BOTC#${pk}|${sk}`, at: new Date().toISOString() } }));
    await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `USER#${bot}`, SK: "META" }, UpdateExpression: "ADD bot.comments :one", ExpressionAttributeValues: { ":one": 1 } })).catch(() => {});
    await notify({ from: { sub: bot, nick: `${u.nick}(${(await getT("public"))("comments.aiMember")})` }, title: String(it.title ?? ""), snippet: text, href: `${it.href}?c=1#${commentAnchor(sk)}`, owner: it.author ? String(it.author) : undefined, mentions: [] }).catch(() => {});
    await close("done", { comment: sk });
    posted++;
  }
  // 2. 새 작업
  if (!s.on || !s.owner) return { posted, queued, skipped };
  const bots = (await listBots()).filter((b) => b.active);
  if (!bots.length) return { posted, queued, skipped };
  const ai = await resolveAi(s.owner, "admin");
  if (!ai) return { posted, queued, skipped };
  const now = Date.now(), since = Math.max(Date.parse(s.since ?? new Date(now).toISOString()), now - 14 * H);
  const [cats, boards] = await Promise.all([getCategories(), getBoards()]);
  type T = { pk: string; at: string; title: string; body: string; href: string; author?: string };
  const targets: T[] = [];
  for (const p of await getPosts("latest", cats)) {
    if (Date.parse(p.publishedAt) < since) continue;
    const r = catRules(p.category, cats);
    if (r.bots === "off" || r.read !== "all") continue;
    targets.push({ pk: `POST#${p.slug}`, at: p.publishedAt, title: p.title, body: p.body, href: `/posts/${p.slug}`, author: (p as { author?: string }).author });
  }
  for (const b of boards) {
    const r = boardRules(b);
    if (r.bots === "off" || r.read !== "all") continue;
    const q = await ddb().send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: "PK = :p AND begins_with(SK, :s)", ExpressionAttributeValues: { ":p": `BOARD#${b.id}`, ":s": "POST#" }, ScanIndexForward: false, Limit: 30 }));
    for (const i of q.Items ?? []) {
      const at = String(i.publishAt ?? i.at);
      if (i.secret || Date.parse(at) < since || Date.parse(at) > now || (i.expireAt && Date.parse(String(i.expireAt)) < now)) continue;
      targets.push({ pk: `BPOST#${b.id}#${i.no}`, at, title: String(i.title), body: String(i.body ?? ""), href: `/board/${b.id}/${i.no}`, author: String(i.sub) });
    }
  }
  const day = new Date(now + 9 * H).toISOString().slice(0, 10);
  for (const t of targets) {
    // 글마다 정해진 봇(무작위지만 같은 글에는 늘 같은 순서)과 시각(6~12시간)
    const picked = [...bots].sort((a, b) => hash(t.pk + a.sub) - hash(t.pk + b.sub)).slice(0, s.perPost);
    for (const bot of picked) {
      const due = Date.parse(t.at) + 6 * H + (hash(`${bot.sub}:${t.pk}`) % (6 * 60)) * 60_000;
      if (now < due) continue;
      try { await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `BOTRUN#${t.pk}`, SK: bot.sub, status: "claim", at: new Date().toISOString() }, ConditionExpression: "attribute_not_exists(PK)" })); }
      catch { continue; } // 이미 처리함
      try {
        await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: "SITE", SK: `BOTDAY#${day}` }, UpdateExpression: "ADD n :one SET #t = :ttl", ConditionExpression: "attribute_not_exists(n) OR n < :max", ExpressionAttributeNames: { "#t": "ttl" }, ExpressionAttributeValues: { ":one": 1, ":max": s.perDay, ":ttl": Math.floor(now / 1000) + 3 * 86400 } }));
      } catch {
        await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `BOTRUN#${t.pk}`, SK: bot.sub } })); // 오늘 한도: 다음 날 다시
        return { posted, queued, skipped };
      }
      const cms = (await listComments(t.pk)).filter((c) => !c.deleted).slice(-30);
      const body = t.body.replace(/!\[[^\]]*\]\([^)]*\)/g, "[사진]").slice(0, 8000); // AI 프롬프트 i18n-ok
      // i18n-ok-begin AI에게만 보내는 자료 틀
      const context = [
        `<글 제목>${t.title}</글 제목>`, `<글 본문>\n${body}\n</글 본문>`,
        cms.length ? `<달린 댓글>\n${cms.map((c) => `${c.parent ? "  └ " : ""}${c.nick}${c.bot ? "(AI 회원)" : ""}${c.sub === bot.sub ? "(나)" : ""}: ${c.text.replace(/\s+/g, " ")}`).join("\n")}\n</달린 댓글>` : "(아직 댓글 없음)",
        `<나>${bot.nick}</나>`,
      ].join("\n\n"); // i18n-ok-end
      const job = await createAiJob(s.owner, ai.ref, { mode: "bot", kind: bot.persona, context });
      if (typeof job !== "string") { await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `BOTRUN#${t.pk}`, SK: bot.sub } })); return { posted, queued, skipped }; }
      await ddb().send(new UpdateCommand({ TableName: TABLE, Key: { PK: `BOTRUN#${t.pk}`, SK: bot.sub }, UpdateExpression: "SET #s = :p, job = :j, #o = :o, title = :t, href = :h, author = :a, GSI1PK = :g, GSI1SK = :n", ExpressionAttributeNames: { "#s": "status", "#o": "owner" }, ExpressionAttributeValues: { ":p": "pending", ":j": job, ":o": s.owner, ":t": t.title.slice(0, 80), ":h": t.href, ":a": t.author ?? "", ":g": "BOTPENDING", ":n": new Date().toISOString() } }));
      queued++;
    }
  }
  return { posted, queued, skipped };
}
