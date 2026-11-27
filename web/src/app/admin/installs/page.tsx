import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { isMakerSite, listInstalls } from "@/lib/installs";
import { InstallsTable } from "@/components/admin/InstallsTable";

export const metadata = { title: "설치 현황" };

export default async function AdminInstalls() {
  const me = await currentUser();
  if (me?.user.grade !== "admin" || !isMakerSite()) redirect("/admin");
  const rows = await listInstalls();
  const now = Date.now();
  return (
    <>
      <h1>설치 현황</h1>
      <p className="lead">WIPH를 설치한 사이트가 설치 마법사를 마칠 때 보낸 보고예요. 개인정보는 없고, 운영자가 &ldquo;사용량 보내기&rdquo;를 끄면 오지 않아서 실제 설치 수보다 적을 수 있어요.</p>
      <InstallsTable rows={rows} now={now} />
    </>
  );
}
