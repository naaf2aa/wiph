import { MembersAdmin } from "@/components/admin/PeopleAdmin";
import { BotsAdmin } from "@/components/admin/BotsAdmin";
import { getBotSettings, listBots } from "@/lib/bots";
import { AI_PROVIDERS, resolveAi } from "@/lib/ai";
import { PromoteForm } from "@/components/admin/PromoteForm";
import { getSettings } from "@/lib/settings";
import { listUsers } from "@/lib/admin-people";
import { currentUser } from "@/lib/auth/session";
import { daysLeft, GRADE_NAME, otpState } from "@/lib/auth/users";
import { kstDate } from "@/lib/sun";

export const metadata = { title: "회원" };

const BLOCK: Record<string, string> = { "": "정상", "1": "1일 정지", "7": "7일 정지", "30": "30일 정지", forever: "영구 차단" };
function blockLabel(block?: string, until?: string) {
  if (!block) return { label: "정상", blocked: false };
  if (block === "forever") return { label: "영구 차단", blocked: true };
  if (until && Date.parse(until) <= Date.now()) return { label: "정상(정지 끝남)", blocked: false };
  return { label: `${BLOCK[block] ?? block}${until ? ` · ${kstDate(until)}까지` : ""}`, blocked: true };
}

export default async function AdminMembers() {
  const [users, me, settings, bots, botSet] = await Promise.all([listUsers(), currentUser(), getSettings(), listBots().catch(() => []), getBotSettings()]);
  const ai = me?.user.grade === "admin" ? await resolveAi(me.user.sub, me.user.grade).catch(() => null) : null;
  const rows = users.filter((u) => !(u as { bot?: unknown }).bot).map((u) => {
    const s = otpState(u), b = blockLabel(u.block, u.blockUntil);
    return {
      sub: u.sub, nick: u.nick ?? "(가입 중)", email: me?.user.grade === "admin" ? u.email : undefined, grade: u.grade, gradeName: GRADE_NAME[u.grade], joined: kstDate(u.joined), joinedIso: u.joined, comments: u.cmtCount ?? 0,
      otp: s === "on" ? "설정함" : s === "required" ? "필수 · 안 함" : s === "grace" ? `${daysLeft(u.otpDue)}일 남음` : "기한 지남",
      otpOn: s === "on", block: u.block ?? "", blockLabel: b.label, blocked: b.blocked,
    };
  });
  return (
    <>
      <h1>회원</h1>
      <p className="lead">가입하면 새내기가 돼요. 등급과 OTP 초기화는 관리자만, 정지는 운영진도 할 수 있어요. 정지된 회원의 글은 남고, 정지 동안에는 로그인과 댓글을 할 수 없어요. 회원 {rows.length}명.</p>
      <section className="admin-box">
      <h2>회원 목록</h2>
      <MembersAdmin rows={rows} isAdmin={me?.user.grade === "admin"} />
      </section>
      {me?.user.grade === "admin" && (
        <section className="admin-box">
          <h2>AI 회원</h2>
          <BotsAdmin bots={bots} settings={{ on: botSet.on, perPost: botSet.perPost, perDay: botSet.perDay, mine: botSet.owner === me.user.sub }} aiName={ai ? `${AI_PROVIDERS[ai.cfg.provider].name} · ${ai.cfg.model}` : null} />
        </section>
      )}
      {me?.user.grade === "admin" && <>
        <section className="admin-box">
        <h2>자동 승급</h2>
        <p className="lead">꺼 두면 정회원 전환은 위 표에서 직접 해요. 꺼 두는 동안에도 회원별 댓글 수와 첫 댓글 날짜는 쌓이고 있어요.</p>
        <PromoteForm rule={settings.promote} />
        </section>
      </>}
    </>
  );
}
