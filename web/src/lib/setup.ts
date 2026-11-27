import "server-only";
import type { Grade } from "./auth/users";
import { createCategory, saveMenu, SLUG_RE } from "./admin";
import { createBoard, getBoards } from "./boards";
import { getCategories, getPosts } from "./db";
import { getSettings, saveSettings, type SiteType } from "./settings";
import { sendTelemetry } from "./telemetry";
import type { MenuItem } from "./types";

/* 설치 마법사: 운영 형태(블로그·커뮤니티·혼합)에 맞춰 첫 카테고리·게시판·메뉴를 만든다. */
export type SetupCat = { id: string; name: string; view: "list" | "gallery"; on: boolean };
export type SetupBoard = { id: string; name: string; desc: string; write: Grade; on: boolean };
export type SetupPlan = { type: SiteType; cats: SetupCat[]; boards: SetupBoard[]; promote: boolean; telemetry: boolean; site?: { name: string; operator: string; contact: string } };

export const PRESETS: Record<SiteType, { cats: SetupCat[]; boards: SetupBoard[] }> = {
  blog: {
    cats: [{ id: "posts", name: "글", view: "list", on: true }, { id: "photos", name: "사진", view: "gallery", on: true }],
    boards: [{ id: "guestbook", name: "방명록", desc: "다녀간 흔적을 남겨 주세요.", write: "new", on: false }],
  },
  community: {
    cats: [{ id: "news", name: "소식", view: "list", on: true }],
    boards: [
      { id: "free", name: "자유게시판", desc: "자유롭게 이야기를 나눠요.", write: "new", on: true },
      { id: "qna", name: "질문과 답", desc: "궁금한 것을 묻고 답해요.", write: "new", on: true },
      { id: "show", name: "자랑하기", desc: "만든 것, 찍은 것을 보여 주세요.", write: "member", on: false },
    ],
  },
  mixed: {
    cats: [{ id: "posts", name: "글", view: "list", on: true }, { id: "photos", name: "사진", view: "gallery", on: true }],
    boards: [{ id: "free", name: "자유게시판", desc: "자유롭게 이야기를 나눠요.", write: "new", on: true }],
  },
};

/** 아직 마법사를 거치지 않은 빈 사이트인지 */
export async function needsSetup(): Promise<boolean> {
  const s = await getSettings();
  if (s.setupDone) return false;
  const [cats, boards] = await Promise.all([getCategories(), getBoards()]);
  return cats.length === 0 && boards.length === 0;
}

const GRADES: Grade[] = ["admin", "staff", "member", "new"];

export async function applySetup(p: SetupPlan): Promise<string | null> {
  if (!(p.type in PRESETS)) return "운영 형태를 골라 주세요.";
  const cats = p.cats.filter((c) => c.on), boards = p.boards.filter((b) => b.on);
  for (const x of [...cats, ...boards]) {
    if (!SLUG_RE.test(x.id)) return `주소 "${x.id}"는 영문 소문자, 숫자, 하이픈으로 2~64자여야 해요.`;
    if (!x.name.trim() || x.name.length > 30) return "이름은 1~30자로 정해 주세요.";
  }
  if (new Set([...cats, ...boards].map((x) => x.id)).size !== cats.length + boards.length) return "주소가 겹쳐요.";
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
