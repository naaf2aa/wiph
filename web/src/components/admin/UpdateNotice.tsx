import Link from "next/link";
import type { Release } from "@/changelog";

/* 관리 화면 맨 위: 새 버전이 나왔을 때만 보인다. 바뀐 점은 접어 두고, 업데이트 방법은 설치 안내서의 명령 한 줄 */
export function UpdateNotice({ latest, current, releases, oneClick = false }: { latest: string; current: string; releases: Release[]; oneClick?: boolean }) {
  const breaking = releases.flatMap((r) => (r.breaking ?? []).map((b) => `${r.version}: ${b}`));
  return (
    <details className="update-notice">
      <summary><b>새 버전 {latest}이 나왔어요.</b> <span className="hint">지금 {current} · 바뀐 점과 업데이트 방법 보기</span></summary>
      {releases.map((r) => (
        <div key={r.version} className="un-rel">
          <h3>{r.version} <small className="hint num">{r.date}</small></h3>
          <ul>{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      ))}
      {breaking.length > 0 && <div className="un-break"><b>업데이트할 때 직접 할 일</b><ul>{breaking.map((b) => <li key={b}>{b}</li>)}</ul></div>}
      {oneClick ? <p className="un-how"><Link className="btn solid" href="/admin/update">업데이트하러 가기</Link></p> : <p className="un-how">업데이트: 설치한 컴퓨터의 저장소 폴더에서 <code>scripts/update.sh &lt;사이트&gt;</code>를 실행하고, 안내에 나오는 <code>terraform apply</code>와 <code>finish</code>까지 하면 돼요. 데이터 변경은 새 버전이 처음 뜰 때 자동으로 실행돼요.</p>}
    </details>
  );
}
