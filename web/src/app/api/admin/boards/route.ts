import { BOARD_KINDS, kindFields } from "@/lib/board-kind";
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { saveMenu, SLUG_RE } from "@/lib/admin";
import { adminGuard, bad } from "@/lib/auth/guard";
import type { Grade } from "@/lib/auth/users";
import { createBoard, deleteBoard, getBoard, getBoards, setBoardFields } from "@/lib/boards";
import { getMenu } from "@/lib/db";
import { getSettings, saveSettings } from "@/lib/settings";
import { bumpContent } from "@/lib/content-cache";
import { getT } from "@/i18n/server";

const GRADES: Grade[] = ["admin", "staff", "member", "new"];

// 게시판 만들기·설정 바꾸기·지우기(관리자만)
export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard({ adminOnly: true }); if (g.err) return g.err;
  const b = (await req.json().catch(() => ({}))) as { confirm?: string; action?: "create" | "update" | "delete" | "groupLabel" | "groupAdd" | "groupRename" | "groupDelete"; label?: string; group?: string; id?: string; name?: string; desc?: string; write?: Grade; secret?: boolean; files?: boolean; menu?: boolean; kind?: string };
  const id = String(b.id ?? "").trim();
  if (b.action === "groupLabel") {
    const label = String(b.label ?? "").trim();
    if (label.length > 12) return bad(t("apiAdminBoards.groupNamesCanBe"));
    const s = await getSettings();
    await saveSettings({ ...s, boardsLabel: label || undefined });
    await bumpContent();
    return NextResponse.json({ ok: true });
  }
  // 게시판 영역: 더 만들기(메뉴에 묶음이 하나 더 생긴다), 이름 바꾸기, 지우기(빈 영역만)
  if (b.action === "groupAdd" || b.action === "groupRename") {
    const label = String(b.label ?? "").trim();
    if (!label || label.length > 12) return bad(t("apiAdminBoards.use112Characters"));
    const s = await getSettings();
    const groups = [...(s.boardGroups ?? [])];
    if (b.action === "groupRename") {
      const g = groups.find((x) => x.id === b.group); if (!g) return bad(t("apiAdminBoards.couldntFindTheArea"), 404);
      g.label = label;
    } else {
      if (groups.length >= 8) return bad(t("apiAdminBoards.youCanCreateUp"));
      const gid = randomBytes(3).toString("hex");
      groups.push({ id: gid, label });
      const menu = await getMenu();
      const at = menu.findIndex((m) => m.key === "boards" || m.key.startsWith("boards-"));
      const last = at < 0 ? menu.findIndex((m) => m.key === "archive") : menu.map((m) => m.key.startsWith("boards")).lastIndexOf(true) + 1;
      menu.splice(last < 0 ? menu.length : last, 0, { key: `boards-${gid}`, show: true, kids: "active" });
      await saveMenu(menu);
    }
    await saveSettings({ ...s, boardGroups: groups });
    await bumpContent();
    return NextResponse.json({ ok: true });
  }
  if (b.action === "groupDelete") {
    const s = await getSettings();
    const gid = String(b.group ?? "");
    if ((await getBoards()).some((x) => x.group === gid)) return bad(t("apiAdminBoards.thisAreaHasBoards"));
    await saveSettings({ ...s, boardGroups: (s.boardGroups ?? []).filter((g) => g.id !== gid) });
    await saveMenu((await getMenu()).filter((m) => m.key !== `boards-${gid}`));
    await bumpContent();
    return NextResponse.json({ ok: true });
  }
  if (b.action === "create") {
    const name = String(b.name ?? "").trim();
    if (!name || name.length > 20) return bad(t("apiAdminBoards.use120Characters"));
    if (!SLUG_RE.test(id)) return bad(t("apiAdminBoards.addressesAre264"));
    const write = GRADES.includes(b.write as Grade) ? (b.write as Grade) : "member";
    const boards = await getBoards();
    const kf = kindFields(String(b.kind ?? "list"));
    const ok = await createBoard({ id, name, desc: String(b.desc ?? "").slice(0, 120), write, secret: !!b.secret, files: !!b.files || kf.view === "gallery", menu: b.menu !== false, order: (boards.at(-1)?.order ?? 0) + 10, ...kf });
    if (!ok) return bad(t("apiAdminBoards.thatAddressAlreadyExists"));
    const menu = await getMenu();
    if (!menu.some((m) => m.key === "boards")) {
      const at = menu.findIndex((m) => m.key === "archive");
      menu.splice(at < 0 ? menu.length : at, 0, { key: "boards", show: true, kids: "active" });
      await saveMenu(menu);
    }
    return NextResponse.json({ ok: true });
  }
  if (b.action === "update") {
    const f: Parameters<typeof setBoardFields>[1] = {};
    if (b.name !== undefined) { const n = String(b.name).trim(); if (!n || n.length > 20) return bad(t("apiAdminBoards.use120Characters")); f.name = n; }
    if (b.desc !== undefined) f.desc = String(b.desc).slice(0, 120);
    if (b.write !== undefined) { if (!GRADES.includes(b.write)) return bad(t("apiAdminBoards.invalidGrade")); f.write = b.write; }
    if (b.secret !== undefined) f.secret = !!b.secret;
    if (b.files !== undefined) f.files = !!b.files;
    if (b.menu !== undefined) f.menu = !!b.menu;
    if (b.kind !== undefined) { if (!(BOARD_KINDS as string[]).includes(String(b.kind))) return bad(t("apiAdminBoards.chooseAType")); Object.assign(f, kindFields(b.kind)); if (f.view === "gallery") f.files = true; }
    if (b.group !== undefined) {
      const gid = String(b.group);
      if (gid && !((await getSettings()).boardGroups ?? []).some((g) => g.id === gid)) return bad(t("apiAdminBoards.couldntFindTheArea"));
      f.group = gid; // 빈 값이면 기본 묶음
    }
    await setBoardFields(id, f);
    return NextResponse.json({ ok: true });
  }
  if (b.action === "delete") {
    const board = await getBoard(id);
    if (!board) return bad(t("apiAdminAccess.couldntFindTheBoard"), 404);
    // 글이 있으면 게시판 이름을 똑같이 써야 지운다(실수 방지)
    if (Number(board.count ?? 0) > 0 && String(b.confirm ?? "").trim() !== board.name) return bad(t("apiAdminBoards.thereArePostsTo", { n: board.count, name: board.name }));
    const n = await deleteBoard(id);
    return NextResponse.json({ ok: true, deleted: n });
  }
  return bad(t("apiAdminAiManage.unknownAction"));
}
