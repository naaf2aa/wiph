import "server-only";
import { createHash } from "node:crypto";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import type { User } from "./auth/users";
import { getT } from "@/i18n/server";

/* 자동 걸러내기(관리 > 신고). 게시판 글, 댓글, 쪽지를 올릴 때 확인한다. 운영진·관리자는 걸러내지 않는다.
   - 금칙어: 띄어쓰기·기호를 빼고 비교한다("광 고"도 걸린다). 걸리면 올리지 않고 이유를 알려 준다
   - 새내기 링크 제한: 새내기는 글 하나에 링크를 정한 수까지만
   - 같은 글 반복: 같은 사람이 같은 내용을 10분 안에 다시 올리면 막는다(도배)
   SITE/MODERATION { on, words[], newLinks, dup } */
export type ModSettings = { on: boolean; words: string[]; newLinks: number; dup: boolean };
export const DEFAULT_MOD: ModSettings = { on: true, words: [], newLinks: 1, dup: true };
const norm = (s: string) => s.toLowerCase().replace(/[\s\p{P}\p{S}_]+/gu, "");

export async function getMod(): Promise<ModSettings> {
  if (!TABLE) return DEFAULT_MOD;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "MODERATION" } }));
  return { ...DEFAULT_MOD, ...((r.Item ?? {}) as Partial<ModSettings>) };
}
export async function saveMod(m: ModSettings): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "MODERATION", ...m } }));
}

/** 올려도 되는지. 막을 때는 안내 문구를 돌려준다 */
export async function screen(user: User, text: string, kind: "post" | "comment" | "dm", opts: { skipDup?: boolean } = {}): Promise<string | null> {
  if (user.grade === "admin" || user.grade === "staff") return null;
  const m = await getMod();
  if (!m.on) return null;
  const n = norm(text);
  const t = await getT("public");
  const hit = m.words.find((w) => { const x = norm(w); return x.length >= 2 && n.includes(x); });
  if (hit) return t("mod.banned");
  if (user.grade === "new" && m.newLinks >= 0) {
    const links = (text.match(/https?:\/\/|www\./gi) ?? []).length;
    if (links > m.newLinks) return m.newLinks === 0 ? t("mod.noLinks") : t("mod.maxLinks", { n: m.newLinks });
  }
  if (m.dup && !opts.skipDup) {
    const prev = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `USER#${user.sub}`, SK: "LASTTEXT" } }))).Item;
    if (prev && prev.h === textHash(kind, text) && Date.now() - Date.parse(String(prev.at)) < 10 * 60_000) return t("mod.dup");
  }
  return null;
}

const textHash = (kind: string, text: string) => createHash("sha1").update(`${kind}:${norm(text)}`).digest("hex").slice(0, 20);
/** 올리기에 성공한 뒤에 부른다(도배 확인용 기록). 실패한 시도는 기록하지 않아 바로 다시 보낼 수 있다 */
export async function markPosted(user: User, text: string, kind: "post" | "comment" | "dm"): Promise<void> {
  if (user.grade === "admin" || user.grade === "staff") return;
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `USER#${user.sub}`, SK: "LASTTEXT", h: textHash(kind, text), at: new Date().toISOString(), ttl: Math.floor(Date.now() / 1000) + 3600 } })).catch(() => {});
}
