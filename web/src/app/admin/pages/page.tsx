import Link from "next/link";
import { getPages } from "@/lib/db";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const tt = await getT("admin");
  return { title: tt("adminMenu.page") };
}

export default async function AdminPages() {
  const tt = await getT("admin");
  const pages = await getPages();
  const tops = pages.filter((p) => !p.parent);
  return (
    <>
      <h1>{tt("adminMenu.page")}</h1>
      <p className="lead">{tt("adminPages.contentYouKeepUpdating")}</p>
      <section className="admin-box">
      <div className="box-head"><h2>{tt("adminPages.pages", { n: pages.length })}</h2><Link className="btn solid" href="/admin/pages/edit">{tt("adminPagesEdit.newPage")}</Link></div>
      {tops.length ? (
        <div className="atable-wrap"><table className="atable">
          <thead><tr><th>{tt("adminMenu.page")}</th><th>{tt("adminPages.address")}</th><th className="r"><span hidden>{tt("admin.view")}</span></th></tr></thead>
          <tbody>
            {tops.flatMap((t) => [t, ...pages.filter((p) => p.parent === t.id)]).map((p) => (
              <tr key={p.id}>
                <td style={p.parent ? { paddingLeft: 28 } : undefined}><Link href={`/admin/pages/edit?id=${p.id}`}><b>{p.title}</b></Link></td>
                <td className="muted">/{p.parent ? `${p.parent}/` : ""}{p.id}</td>
                <td className="r"><Link className="tool-link" href={p.parent ? `/${p.parent}/${p.id}` : `/${p.id}`}>{tt("admin.view")}</Link></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : <div className="empty"><span>{tt("adminPages.noPagesYetCreate")}</span></div>}
      </section>
    </>
  );
}
