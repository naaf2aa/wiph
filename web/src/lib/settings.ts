import "server-only";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";

/* 사이트 설정(관리 화면에서 바꾸는 값). PK SITE, SK SETTINGS 한 항목에 둔다.
   - setupDone: 설치 마법사를 마친 시각(없으면 빈 사이트일 때 마법사로 보낸다)
   - siteType: 마법사에서 고른 운영 형태
   - telemetry: 제작자에게 설치 사실·익명 사용량 집계를 보낼지(기본 켜짐, README·마법사에서 안내)
   - installId: 이 설치를 구분하는 무작위 번호(사용량 집계용, 개인정보 아님) */
export type PromoteRule = { on: boolean; days: number; comments: number };
export type SiteType = "blog" | "community" | "mixed";
export type Settings = { promote: PromoteRule; setupDone?: string; siteType?: SiteType; telemetry: boolean; installId?: string;
  updateCheck?: boolean; // 새 버전 알림(제작자 사이트에 하루 한 번 최신 버전을 묻는다). 기본 켜짐
  blogAi?: { comment?: boolean; who?: string }; // 블로그 글 댓글의 AI 허용(comment, who만 쓴다). 예전 값, 지금은 카테고리마다(권한 탭)
  boardsLabel?: string; // 메인 메뉴의 게시판 묶음 이름(비우면 "게시판")
  boardGroups?: { id: string; label: string }[]; // 더 만든 게시판 영역(메뉴 boards-<id>). 영역이 없는 게시판은 기본 묶음
};
export const DEFAULT_SETTINGS: Settings = { promote: { on: false, days: 7, comments: 5 }, telemetry: true };

export async function getSettings(): Promise<Settings> {
  if (!TABLE) return DEFAULT_SETTINGS;
  const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "SETTINGS" } }));
  const item = (r.Item ?? {}) as Partial<Settings>;
  return { ...DEFAULT_SETTINGS, ...item, promote: { ...DEFAULT_SETTINGS.promote, ...(item.promote ?? {}) }, telemetry: item.telemetry !== false };
}

export async function saveSettings(s: Settings): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "SETTINGS", ...s } }));
}
