import Link from "next/link";
import type { Release } from "@/changelog";
import { getLang, getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";

/* 관리 화면 맨 위: 새 버전이 나왔을 때만 보인다. 바뀐 점은 접어 두고, 업데이트 방법은 설치 안내서의 명령 한 줄 */
export async function UpdateNotice({ latest, current, releases, oneClick = false, docker = false }: { latest: string; current: string; releases: Release[]; oneClick?: boolean; docker?: boolean }) {
  const [t, lang] = await Promise.all([getT("admin"), getLang()]);
  const breaking = releases.flatMap((r) => (r.breaking ?? []).map((b) => `${r.version}: ${b}`));
  return (
    <details className="update-notice">
      <summary><b>{t("updateNotice.versionIsOut", { latest })}</b> <span className="hint">{t("updateNotice.nowSeeWhatChanged", { current })}</span></summary>
      {releases.map((r) => (
        <div key={r.version} className="un-rel">
          <h3>{r.version} <small className="hint num">{r.date}</small></h3>
          <ul>{(lang !== "ko" && r.en?.length ? r.en : r.notes).map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      ))}
      {breaking.length > 0 && <div className="un-break"><b>{t("updateNotice.thingsToDoYourself")}</b><ul>{breaking.map((b) => <li key={b}>{b}</li>)}</ul></div>}
      {docker ? <p className="un-how">{rich(t("updateNotice.dockerHow"), { code: <code>docker compose pull && docker compose up -d</code> })}</p> : oneClick ? <p className="un-how"><Link className="btn solid" href="/admin/update">{t("updateNotice.goToUpdate")}</Link></p> : <p className="un-how">{rich(t("updateNotice.toUpdateRunIn"), { code: <code>{t("updateNotice.scriptsUpdateShSite")}</code>, code2: <code>terraform apply</code>, code3: <code>finish</code> })}</p>}
    </details>
  );
}
