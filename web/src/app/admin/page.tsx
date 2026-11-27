import Link from "next/link";
import { redirect } from "next/navigation";
import { needsSetup } from "@/lib/setup";
import { allPostsAdmin } from "@/lib/admin";
import { getCategories } from "@/lib/db";
import { kstDate } from "@/lib/sun";

export const metadata = { title: "글" };

function postState(p: { status: string; publishedAt: string }) {
  return p.status === "draft" ? "임시저장" : Date.parse(p.publishedAt) > Date.now() ? `예약 ${kstDate(p.publishedAt)}` : "발행";
}

export default async function AdminPosts() {
  // 새로 설치한 빈 사이트는 설치 마법사부터
  if (await needsSetup()) redirect("/admin/setup");
  const [posts, cats] = await Promise.all([allPostsAdmin(), getCategories()]);
  const state = postState;
  return (
    <>
      <h1>글 목록</h1>
      <p className="lead">임시저장과 예약 글까지 모두 보여요. 제목을 누르면 고칠 수 있어요.</p>
      <section className="admin-box">
      <div className="box-head"><h2>글 {posts.length}개</h2><Link className="btn solid" href="/admin/write">새 글 쓰기</Link></div>
      <div className="atable-wrap"><table className="atable">
        <thead><tr><th>제목</th><th>카테고리</th><th>상태</th><th className="r">날짜</th><th className="r"><span hidden>보기</span></th></tr></thead>
        <tbody>
          {posts.map((p) => (
            <tr key={p.slug}>
              <td><Link href={`/admin/write?slug=${p.slug}`}><b>{p.title}</b></Link></td>
              <td className="muted">{cats.find((c) => c.id === p.category)?.name ?? p.category}</td>
              <td><span className={`state${state(p) === "발행" ? "" : " arch"}`}>{state(p)}</span></td>
              <td className="r muted num">{kstDate(p.publishedAt)}</td>
              <td className="r">{state(p) === "발행" && <Link className="tool-link" href={`/posts/${p.slug}`}>보기</Link>}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      </section>
    </>
  );
}
