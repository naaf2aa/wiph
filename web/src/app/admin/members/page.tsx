import { MembersAdmin } from "@/components/admin/PeopleAdmin";
import { BotsAdmin } from "@/components/admin/BotsAdmin";
import { getBotSettings, listBots } from "@/lib/bots";
import { AI_PROVIDERS, resolveAi } from "@/lib/ai";
import { PromoteForm } from "@/components/admin/PromoteForm";
import { getSettings } from "@/lib/settings";
import { listUsers } from "@/lib/admin-people";
import { currentUser } from "@/lib/auth/session";
import { daysLeft, otpState } from "@/lib/auth/users";
import { fmtYmd } from "@/lib/zone";
import { getZone } from "@/lib/zone-server";
import type { Zone } from "@/lib/zone";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT("admin");
  return { title: t("adminMembers.members") };
}

type TA = Awaited<ReturnType<typeof getT<"admin">>>;
const nowMs = () => Date.now();
function blockLabel(t: TA, z: Zone, block?: string, until?: string) {
  if (!block) return { label: t("block.none"), blocked: false };
  if (block === "forever") return { label: t("block.forever"), blocked: true };
  if (until && Date.parse(until) <= nowMs()) return { label: t("block.ended"), blocked: false };
  const name = block === "1" || block === "7" || block === "30" ? t("block.days", { n: Number(block) }) : block;
  return { label: until ? t("block.until", { name, date: fmtYmd(until, z) }) : name, blocked: true };
}

export default async function AdminMembers() {
  const t = await getT("admin");
  const tp = await getT("public");
  const z = await getZone();
  const [users, me, settings, bots, botSet] = await Promise.all([listUsers(), currentUser(), getSettings(), listBots().catch(() => []), getBotSettings()]);
  const ai = me?.user.grade === "admin" ? await resolveAi(me.user.sub, me.user.grade).catch(() => null) : null;
  const rows = users.filter((u) => !(u as { bot?: unknown }).bot).map((u) => {
    const s = otpState(u), b = blockLabel(t, z, u.block, u.blockUntil);
    return {
      sub: u.sub, nick: u.nick ?? t("adminMembers.signingUp"), email: me?.user.grade === "admin" ? u.email : undefined, grade: u.grade, gradeName: tp(`grade.${u.grade}`), joined: fmtYmd(u.joined, z), joinedIso: u.joined, comments: u.cmtCount ?? 0,
      otp: s === "on" ? t("adminMembers.on") : s === "required" ? t("adminMembers.requiredNotSet") : s === "grace" ? t("adminMembers.daysLeft", { daysLeft: daysLeft(u.otpDue) }) : t("adminMembers.overdue"),
      otpOn: s === "on", block: u.block ?? "", blockLabel: b.label, blocked: b.blocked,
    };
  });
  return (
    <>
      <h1>{t("adminMembers.members")}</h1>
      <p className="lead">{t("adminMembers.newMembersStartAs", { n: rows.length })}</p>
      <section className="admin-box">
      <h2>{t("adminMembers.memberList")}</h2>
      <MembersAdmin rows={rows} isAdmin={me?.user.grade === "admin"} />
      </section>
      {me?.user.grade === "admin" && (
        <section className="admin-box">
          <h2>{t("adminMembers.aiMembers")}</h2>
          <BotsAdmin bots={bots} settings={{ on: botSet.on, perPost: botSet.perPost, perDay: botSet.perDay, mine: botSet.owner === me.user.sub }} aiName={ai ? `${AI_PROVIDERS[ai.cfg.provider].name} · ${ai.cfg.model}` : null} />
        </section>
      )}
      {me?.user.grade === "admin" && <>
        <section className="admin-box">
        <h2>{t("adminMembers.autoPromotion")}</h2>
        <p className="lead">{t("adminMembers.whileOffPromoteTo")}</p>
        <PromoteForm rule={settings.promote} />
        </section>
      </>}
    </>
  );
}
