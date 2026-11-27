import Link from "next/link";
import { getPages } from "@/lib/db";

export const metadata = { title: "페이지" };

export default async function AdminPages() {
  const pages = await getPages();
  const tops = pages.filter((p) => !p.parent);
  return (
    <>
      <h1>페이지</h1>
      <p className="lead">장비 목록처럼 고쳐 가며 쓰는 내용이에요. 날짜·댓글·RSS가 없고, 최상단 페이지는 메뉴에 붙어요. 2단계까지 만들 수 있어요.</p>
      <section className="admin-box">
      <div className="box-head"><h2>페이지 {pages.length}개</h2><Link className="btn solid" href="/admin/pages/edit">새 페이지</Link></div>
      {tops.length ? (
        <div className="atable-wrap"><table className="atable">
          <thead><tr><th>페이지</th><th>주소</th><th className="r"><span hidden>보기</span></th></tr></thead>
          <tbody>
            {tops.flatMap((t) => [t, ...pages.filter((p) => p.parent === t.id)]).map((p) => (
              <tr key={p.id}>
                <td style={p.parent ? { paddingLeft: 28 } : undefined}><Link href={`/admin/pages/edit?id=${p.id}`}><b>{p.title}</b></Link></td>
                <td className="muted">/{p.parent ? `${p.parent}/` : ""}{p.id}</td>
                <td className="r"><Link className="tool-link" href={p.parent ? `/${p.parent}/${p.id}` : `/${p.id}`}>보기</Link></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : <div className="empty"><span>아직 페이지가 없어요. 새 페이지를 만들어 보세요.</span></div>}
      </section>
    </>
  );
}
