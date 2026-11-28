import "server-only";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { cmpVersion, type Release } from "@/changelog";
import { CORE } from "@/core";
import { ddb, TABLE } from "./aws";
import { getSettings } from "./settings";
import { isOneClick, latestUrl } from "./deploy";

/* 새 버전 알림. 제작자 사이트의 /api/version 을 하루 한 번 물어 SITE/UPDATE 에 둔다(관리 화면이 열릴 때만, 3초 제한).
   보내는 것은 없다(주소 요청 하나). 관리 > 백업 "제작자와 연결"에서 끌 수 있다. */
export const VERSION_URL = "https://deltav.quest/api/version";
export type UpdateInfo = { latest: string; newer: Release[]; checkedAt: string; template?: number };

export async function checkUpdates(): Promise<UpdateInfo | null> {
  if (!TABLE) return null;
  const s = await getSettings();
  if (s.updateCheck === false) return null;
  const cur = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "UPDATE" } }))).Item as { latest?: string; releases?: Release[]; checkedAt?: string; template?: number } | undefined;
  let latest = cur?.latest, releases = cur?.releases ?? [], checkedAt = cur?.checkedAt ?? "", template = cur?.template;
  if (!checkedAt || Date.now() - Date.parse(checkedAt) > 86400000) {
    checkedAt = new Date().toISOString();
    if (isOneClick()) {
      // 원클릭 설치: 배포판 버킷의 latest.json { version, template, date, notes }
      const r = await fetch(latestUrl(), { signal: AbortSignal.timeout(3000), cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null) as { version?: string; template?: number; date?: string; notes?: string[]; en?: string[] } | null;
      if (r?.version) { latest = String(r.version).slice(0, 20); template = Number(r.template) || undefined; releases = [{ version: latest, date: String(r.date ?? ""), notes: (r.notes ?? []).slice(0, 30).map(String), ...(Array.isArray(r.en) ? { en: r.en.slice(0, 30).map(String) } : {}) }]; }
    } else {
      const r = await fetch(VERSION_URL, { signal: AbortSignal.timeout(3000), cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null) as { latest?: string; releases?: Release[] } | null;
      if (r?.latest && Array.isArray(r.releases)) { latest = String(r.latest).slice(0, 20); releases = r.releases.slice(0, 20); }
    }
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "UPDATE", latest, releases, checkedAt, template } })).catch(() => {});
  }
  if (!latest) return null;
  const newer = releases.filter((x) => cmpVersion(String(x.version), CORE.version) > 0);
  return { latest, newer, checkedAt, template };
}
