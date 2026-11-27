import type { Grade } from "./auth/users";

/* 권한(관리 > 권한). 서버와 화면이 같이 쓴다.
   곳(블로그 카테고리, 게시판)마다 다섯 가지를 등급으로 정한다: 읽기, 글쓰기, 댓글, 글쓰기 AI, 댓글 AI.
   - 값: all(로그인 안 한 사람까지 누구나, 읽기만) / new(새내기 이상) / member(정회원 이상) / staff(운영진 이상) / admin(관리자만) / off(AI 끄기)
   - 게시판: BOARD#<id>/META의 read, write, comment, aiPost, aiComment. 없으면 기본값(읽기 누구나, 댓글 새내기 이상, AI 새내기 이상)
     예전 ai { post, comment, who } 값도 읽는다.
   - 블로그: CAT#<id>/META의 read, comment, aiComment. 하위 카테고리는 비워 두면 상위 카테고리를 따른다. 글쓰기는 관리 화면(운영진)만.
   읽기를 막은 곳의 글은 검색엔진·사이트맵·RSS·새 글 알림에서 빠지고, 권한 없는 사람에게는 제목만 보인다. */
export type Level = "off" | "all" | Grade;
export const RANK: Record<Grade, number> = { admin: 0, staff: 1, member: 2, new: 3 };
export const LEVEL_NAME: Record<Level, string> = { all: "누구나", new: "새내기 이상", member: "정회원 이상", staff: "운영진 이상", admin: "관리자만", off: "끔" };
export const READ_LEVELS: Level[] = ["all", "new", "member", "staff", "admin"];
export const WRITE_LEVELS: Level[] = ["new", "member", "staff", "admin"];
export const AI_LEVELS: Level[] = ["off", "new", "member", "staff", "admin"];
export const BOT_LEVELS: Level[] = ["off", "all"];
export type Rules = { read: Level; write: Level; comment: Level; aiPost: Level; aiComment: Level; bots: Level }; // bots: AI 회원 댓글(off 또는 all=켬)
export type RuleKey = keyof Rules;

export function allows(grade: Grade | null | undefined, level: Level): boolean {
  if (level === "off") return false;
  if (level === "all") return true;
  if (!grade) return false;
  return RANK[grade] <= RANK[level];
}

type LegacyAi = { post?: boolean; comment?: boolean; who?: string };
const legacy = (on: boolean | undefined, who?: string): Level => (on === false ? "off" : who === "admin" ? "admin" : who === "staff" ? "staff" : "new");

export type BoardAccess = { write: Grade; read?: Level; comment?: Level; aiPost?: Level; aiComment?: Level; bots?: Level; ai?: LegacyAi };
export function boardRules(b: BoardAccess): Rules {
  return { read: b.read ?? "all", write: b.write, comment: b.comment ?? "new", aiPost: b.aiPost ?? legacy(b.ai?.post, b.ai?.who), aiComment: b.aiComment ?? legacy(b.ai?.comment, b.ai?.who), bots: b.bots ?? "off" };
}

export type CatAccess = { id: string; parent?: string; read?: Level; comment?: Level; aiComment?: Level; bots?: Level };
/** 블로그 카테고리 권한. 하위 카테고리는 비운 값을 상위에서 받는다. blogAi: 예전 사이트 설정(댓글 AI) */
export function catRules(id: string, cats: CatAccess[], blogAi?: LegacyAi): Rules {
  const c = cats.find((x) => x.id === id), p = c?.parent ? cats.find((x) => x.id === c.parent) : undefined;
  return {
    read: c?.read ?? p?.read ?? "all", write: "staff", comment: c?.comment ?? p?.comment ?? "new", aiPost: "staff",
    aiComment: c?.aiComment ?? p?.aiComment ?? legacy(blogAi?.comment, blogAi?.who),
    bots: c?.bots ?? p?.bots ?? "off",
  };
}

export function cleanLevel(v: unknown, allowed: Level[]): Level | null {
  return allowed.includes(v as Level) ? (v as Level) : null;
}

/** AI로 쓴 표시: 도움(일부) / 작성(절반 이상) */
export type AiLabel = "help" | "write";
export const cleanAiLabel = (v: unknown): AiLabel | undefined => (v === "help" || v === "write" ? v : undefined);
