import Link from "next/link";
import { SOURCES, summary } from "@/lib/stats";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminStats.stats") };
}

export default async function AdminStats({ searchParams }: PageProps<"/admin/stats">) {
  const t = await getT("admin");
  const sp = (await searchParams) as { d?: string };
  const n = sp.d === "30" ? 30 : sp.d === "90" ? 90 : 7;
  const s = await summary(n);
  const max = Math.max(1, ...s.days.map((d) => d.n));
  const srcTotal = s.sources.reduce((a, b) => a + b[1], 0);
  return (
    <>
      <h1>{t("adminStats.stats")}</h1>
      <p className="lead">{t("adminStats.countsScreenViewsOnly")}</p>
      <section className="admin-box stat-days">
        <h2>{t("adminStats.dailyViews")}</h2>
        <div className="seg" role="group" aria-label={t("adminStats.period")}>
          {[7, 30, 90].map((d) => <Link key={d} href={`/admin/stats?d=${d}`} className={`seg-link${d === n ? " on" : ""}`} aria-current={d === n ? "page" : undefined}>{t("adminStats.days", { d })}</Link>)}
        </div>
        <p className="stat-total"><b className="num">{s.total.toLocaleString("ko-KR")}</b> {t("adminStats.viewsLastDays", { n })}</p>
        <div className="stat-bars" role="img" aria-label={t("adminStats.viewsPerDay", { v: s.days.map((d) => `${d.day.slice(5)} ${d.n}`).join(", ") })}>
          {s.days.map((d) => (
            <div key={d.day} className="bar" title={`${d.day} · ${d.n}`}>
              <span style={{ height: `${(d.n / max) * 100}%` }} />
              {(n <= 7 || d.day.endsWith("01") || d.day === s.days[0].day) && <small className="num">{d.day.slice(5).replace("-", ".")}</small>}
            </div>
          ))}
        </div>
      </section>
      <section className="stat-reads admin-box">
        <h2>{t("adminStats.readThroughRate")}</h2>
        <p className="hint">{t("adminStats.visitsThatScrolledTo")}</p>
        {s.reads.length ? (
          <table className="atable"><thead><tr><th>{t("admin.posts")}</th><th className="r">{t("adminStats.views")}</th><th className="r">{t("adminStats.readToTheEnd")}</th><th className="r">{t("adminStats.rate")}</th></tr></thead><tbody>
            {s.reads.map((r) => <tr key={r.path}><td><Link href={r.path}>{r.path}</Link></td><td className="r num">{r.views}</td><td className="r num">{r.reads}</td><td className="r num"><span className="read-ratio" style={{ ["--r" as string]: `${Math.round((r.reads / Math.max(1, r.views)) * 100)}%` }}>{Math.round((r.reads / Math.max(1, r.views)) * 100)}%</span></td></tr>)}
          </tbody></table>
        ) : <p className="hint">{t("adminStats.noDataYet")}</p>}
      </section>
      <div className="stat-grid">
        <section className="admin-box">
          <h2>{t("adminStats.mostViewed")}</h2>
          {s.paths.length ? <table className="atable"><tbody>{s.paths.map(([p, v]) => <tr key={p}><td><Link href={p}>{p}</Link></td><td className="r num">{v}</td></tr>)}</tbody></table> : <p className="hint">{t("adminStats.noDataYet")}</p>}
        </section>
        <section className="admin-box">
          <h2>{t("adminStats.trafficSources")}</h2>
          <p className="hint">{t("adminStats.countsOnlyTheFirst")}</p>
          {s.sources.length ? <table className="atable"><tbody>{s.sources.map(([k, v]) => <tr key={k}><td>{(SOURCES as readonly string[]).includes(k) ? t(k === "other" ? "source.elsewhere" : `source.${k as Exclude<(typeof SOURCES)[number], "other">}`) : k}</td><td className="r num">{v} <span className="muted">({Math.round((v / srcTotal) * 100)}%)</span></td></tr>)}</tbody></table> : <p className="hint">{t("adminStats.noDataYet")}</p>}
          {s.hosts.length > 0 && <>
            <h3>{t("adminStats.referringSites")}</h3>
            <table className="atable"><tbody>{s.hosts.map(([h, v]) => <tr key={h}><td>{h}</td><td className="r num">{v}</td></tr>)}</tbody></table>
          </>}
        </section>
      </div>
    </>
  );
}
