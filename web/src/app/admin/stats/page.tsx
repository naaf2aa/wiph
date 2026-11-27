import Link from "next/link";
import { SOURCES, summary } from "@/lib/stats";

export const metadata = { title: "통계" };

export default async function AdminStats({ searchParams }: PageProps<"/admin/stats">) {
  const sp = (await searchParams) as { d?: string };
  const n = sp.d === "30" ? 30 : sp.d === "90" ? 90 : 7;
  const s = await summary(n);
  const max = Math.max(1, ...s.days.map((d) => d.n));
  const srcTotal = s.sources.reduce((a, b) => a + b[1], 0);
  return (
    <>
      <h1>통계</h1>
      <p className="lead">쿠키나 IP를 쓰지 않고 화면을 연 횟수만 세요. 운영진 본인 방문과 검색 로봇은 빼요. 같은 사람이 여러 번 열면 여러 번 세져요.</p>
      <section className="admin-box stat-days">
        <h2>하루 조회</h2>
        <div className="seg" role="group" aria-label="기간">
          {[7, 30, 90].map((d) => <Link key={d} href={`/admin/stats?d=${d}`} className={`seg-link${d === n ? " on" : ""}`} aria-current={d === n ? "page" : undefined}>{d}일</Link>)}
        </div>
        <p className="stat-total"><b className="num">{s.total.toLocaleString("ko-KR")}</b> 조회 · 최근 {n}일</p>
        <div className="stat-bars" role="img" aria-label={`하루 조회 수: ${s.days.map((d) => `${d.day.slice(5)} ${d.n}`).join(", ")}`}>
          {s.days.map((d) => (
            <div key={d.day} className="bar" title={`${d.day} · ${d.n}`}>
              <span style={{ height: `${(d.n / max) * 100}%` }} />
              {(n <= 7 || d.day.endsWith("01") || d.day === s.days[0].day) && <small className="num">{d.day.slice(5).replace("-", ".")}</small>}
            </div>
          ))}
        </div>
      </section>
      <section className="stat-reads admin-box">
        <h2>글 읽기 비율</h2>
        <p className="hint">글 끝까지 내려가 잠시 머문 방문 ÷ 조회. 빨리 훑어 내린 것은 세지 않아요. 11월 26일부터 세기 시작했어요.</p>
        {s.reads.length ? (
          <table className="atable"><thead><tr><th>글</th><th className="r">조회</th><th className="r">끝까지 읽음</th><th className="r">비율</th></tr></thead><tbody>
            {s.reads.map((r) => <tr key={r.path}><td><Link href={r.path}>{r.path}</Link></td><td className="r num">{r.views}</td><td className="r num">{r.reads}</td><td className="r num"><span className="read-ratio" style={{ ["--r" as string]: `${Math.round((r.reads / Math.max(1, r.views)) * 100)}%` }}>{Math.round((r.reads / Math.max(1, r.views)) * 100)}%</span></td></tr>)}
          </tbody></table>
        ) : <p className="hint">아직 기록이 없어요.</p>}
      </section>
      <div className="stat-grid">
        <section className="admin-box">
          <h2>많이 본 화면</h2>
          {s.paths.length ? <table className="atable"><tbody>{s.paths.map(([p, v]) => <tr key={p}><td><Link href={p}>{p}</Link></td><td className="r num">{v}</td></tr>)}</tbody></table> : <p className="hint">아직 기록이 없어요.</p>}
        </section>
        <section className="admin-box">
          <h2>들어온 경로</h2>
          <p className="hint">사이트 밖에서 처음 들어온 방문만 세요.</p>
          {s.sources.length ? <table className="atable"><tbody>{s.sources.map(([k, v]) => <tr key={k}><td>{SOURCES[k] ?? k}</td><td className="r num">{v} <span className="muted">({Math.round((v / srcTotal) * 100)}%)</span></td></tr>)}</tbody></table> : <p className="hint">아직 기록이 없어요.</p>}
          {s.hosts.length > 0 && <>
            <h3>들어온 사이트</h3>
            <table className="atable"><tbody>{s.hosts.map(([h, v]) => <tr key={h}><td>{h}</td><td className="r num">{v}</td></tr>)}</tbody></table>
          </>}
        </section>
      </div>
    </>
  );
}
