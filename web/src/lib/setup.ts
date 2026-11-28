import "server-only";
import type { Grade } from "./auth/users";
import { createCategory, saveMenu, SLUG_RE } from "./admin";
import { createBoard, getBoards } from "./boards";
import { getCategories, getPosts } from "./db";
import { getSettings, saveSettings, type SiteType } from "./settings";
import { sendTelemetry } from "./telemetry";
import type { MenuItem } from "./types";
import { getT } from "@/i18n/server";

/* 설치 마법사: 운영 형태(블로그·커뮤니티·혼합)에 맞춰 첫 카테고리·게시판·메뉴를 만든다. */
export type SetupCat = { id: string; name: string; view: "list" | "gallery"; on: boolean };
export type SetupBoard = { id: string; name: string; desc: string; write: Grade; on: boolean };
export type SetupPlan = { type: SiteType; cats: SetupCat[]; boards: SetupBoard[]; promote: boolean; telemetry: boolean; site?: { name: string; operator: string; contact: string } };

/* 운영 형태별 처음 값. 이름·설명은 사이트 언어 사전(admin preset.*)에서 채운다(presets(t)) */
type Preset = { cats: Omit<SetupCat, "name">[]; boards: Omit<SetupBoard, "name" | "desc">[] };
const PRESET_IDS: Record<SiteType, Preset> = {
  blog: {
    cats: [{ id: "posts", view: "list", on: true }, { id: "photos", view: "gallery", on: true }],
    boards: [{ id: "guestbook", write: "new", on: false }],
  },
  community: {
    cats: [{ id: "news", view: "list", on: true }],
    boards: [
      { id: "free", write: "new", on: true },
      { id: "qna", write: "new", on: true },
      { id: "show", write: "member", on: false },
    ],
  },
  mixed: {
    cats: [{ id: "posts", view: "list", on: true }, { id: "photos", view: "gallery", on: true }],
    boards: [{ id: "free", write: "new", on: true }],
  },
};
export const SITE_TYPES = Object.keys(PRESET_IDS) as SiteType[];
type PresetCat = "posts" | "photos" | "news";
type PresetBoard = "guestbook" | "free" | "qna" | "show";
/** 사이트 언어로 채운 처음 값 */
export function presets(t: Awaited<ReturnType<typeof getT<"admin">>>): Record<SiteType, { cats: SetupCat[]; boards: SetupBoard[] }> {
  const out = {} as Record<SiteType, { cats: SetupCat[]; boards: SetupBoard[] }>;
  for (const k of SITE_TYPES) out[k] = {
    cats: PRESET_IDS[k].cats.map((c) => ({ ...c, name: t(`preset.cat.${c.id as PresetCat}`) })),
    boards: PRESET_IDS[k].boards.map((b) => ({ ...b, name: t(`preset.board.${b.id as PresetBoard}.name`), desc: t(`preset.board.${b.id as PresetBoard}.desc`) })),
  };
  return out;
}

/** 아직 마법사를 거치지 않은 빈 사이트인지 */
export async function needsSetup(): Promise<boolean> {
  const s = await getSettings();
  if (s.setupDone) return false;
  const [cats, boards] = await Promise.all([getCategories(), getBoards()]);
  return cats.length === 0 && boards.length === 0;
}

const GRADES: Grade[] = ["admin", "staff", "member", "new"];

export async function applySetup(p: SetupPlan): Promise<string | null> {
  const t = await getT("public");
  if (!SITE_TYPES.includes(p.type)) return t("setup.chooseHowYoullRun");
  const cats = p.cats.filter((c) => c.on), boards = p.boards.filter((b) => b.on);
  for (const x of [...cats, ...boards]) {
    if (!SLUG_RE.test(x.id)) return t("setup.theAddressMustBe", { id: x.id });
    if (!x.name.trim() || x.name.length > 30) return t("setup.use130Characters");
  }
  if (new Set([...cats, ...boards].map((x) => x.id)).size !== cats.length + boards.length) return t("setup.theAddressesOverlap");
  const menu: MenuItem[] = [];
  if (cats.length) menu.push({ key: "latest", show: true });
  let order = 10;
  for (const c of cats) {
    await createCategory({ id: c.id, name: c.name.trim(), order, view: c.view === "gallery" ? "gallery" : "list" });
    menu.push({ key: `cat-${c.id}`, show: true, kids: "always" });
    order += 10;
  }
  order = 10;
  for (const b of boards) {
    await createBoard({ id: b.id, name: b.name.trim(), desc: b.desc.slice(0, 120), write: GRADES.includes(b.write) ? b.write : "member", secret: false, files: false, menu: true, order });
    order += 10;
  }
  if (boards.length) menu.push({ key: "boards", show: true });
  menu.push({ key: "archive", show: true });
  await saveMenu(menu);
  const s = await getSettings();
  await saveSettings({ ...s, setupDone: new Date().toISOString(), siteType: p.type, telemetry: p.telemetry, promote: { ...s.promote, on: p.promote } });
  await sendTelemetry({ event: "install", siteType: p.type, counts: { categories: cats.length, boards: boards.length, posts: (await getPosts("latest")).length } });
  return null;
}
