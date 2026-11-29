import "server-only";
import { randomBytes } from "node:crypto";
import pkg from "../../package.json";
import { SITE_HOST } from "@/site";
import { getSettings, saveSettings } from "./settings";
import { DOCKER } from "./aws";

/* 사용량 보내기(제작자에게). 기본 켜짐, 관리 > 백업에서 끌 수 있다. README와 설치 마법사에서 안내한다.
   보내는 것: 설치 번호(무작위), 소프트웨어 버전, 사이트 도메인, 운영 형태, 글·게시판 개수 같은 집계. 회원 정보는 보내지 않는다.
   받는 곳은 제작자 사이트의 /api/telemetry. 실패해도 사이트 동작에는 영향이 없다(3초 제한). */
export const TELEMETRY_URL = "https://deltav.quest/api/telemetry";
export const VERSION = pkg.version;

export type TelemetryEvent = { event: "install" | "usage"; installId: string; version: string; domain: string; siteType?: string; counts?: Record<string, number> };

export async function sendTelemetry(e: Omit<TelemetryEvent, "installId" | "version" | "domain">): Promise<void> {
  // 도커 설치(실험판)는 보내지 않는다(11/29 결정)
  if (DOCKER) return;
  const s = await getSettings();
  if (!s.telemetry) return;
  let installId = s.installId;
  if (!installId) { installId = randomBytes(12).toString("hex"); await saveSettings({ ...s, installId }); }
  const body: TelemetryEvent = { ...e, installId, version: VERSION, domain: SITE_HOST };
  await fetch(TELEMETRY_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(3000) }).catch(() => {});
}
