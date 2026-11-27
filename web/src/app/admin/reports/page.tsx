import { ReportsAdmin } from "@/components/admin/PeopleAdmin";
import { openReports } from "@/lib/admin-people";
import { ModerationForm } from "@/components/admin/ModerationForm";
import { getMod } from "@/lib/moderation";
import { currentUser } from "@/lib/auth/session";

export const metadata = { title: "신고·걸러내기" };

export default async function AdminReports() {
  const [mod, me] = await Promise.all([getMod(), currentUser()]);
  const rows = (await openReports()).map((r) => {
    const k = new Date(Date.parse(r.at) + 9 * 3600000); const p = (n: number) => String(n).padStart(2, "0");
    return { ...r, at: `${p(k.getUTCMonth() + 1)}.${p(k.getUTCDate())} ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}` };
  });
  return (
    <>
      <h1>신고</h1>
      <p className="lead">처리하지 않은 신고만 보여요. 문제없으면 닫고, 규칙에 어긋나면 댓글을 지워요. 신고한 사람은 운영진에게만 보여요.</p>
      <section className="admin-box">
      <h2>처리할 신고 {rows.length ? <small className="hint num">{rows.length}건</small> : null}</h2>
      <ReportsAdmin rows={rows} />
      </section>
      {me?.user.grade === "admin" && <>
        <section className="admin-box">
        <h2>자동 걸러내기</h2>
        <p className="lead">금칙어, 새내기의 링크, 같은 글 반복을 올리기 전에 막아요. 막힌 글은 저장되지 않아서 신고 목록에도 쌓이지 않아요.</p>
        <ModerationForm init={mod} />
        </section>
      </>}
    </>
  );
}
