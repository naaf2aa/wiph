import { NextResponse, type NextRequest } from "next/server";
import { GetCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "@/lib/aws";
import { adminGuard, bad, fail } from "@/lib/auth/guard";
import { AI_PROVIDERS, countAi, createAiJob, resolveAi } from "@/lib/ai";
import {
  addPhotoEvidence, addTextEvidence, deleteWork, dropEvidenceOf, dropUsedEvidence, findSources, getPrefs, savePrefs, workRefs, EVIDENCE_MAX, getWork, listEvidence, listWorks, newWork, putWork, removeEvidence,
  ROLES, STYLES, TEXT_MAX, WORK_PHOTOS_MAX, WORK_REFS_MAX, type Role, type Style, type WorkRef,
} from "@/lib/work";
import { listRecords, recordText, type RecordKind } from "@/lib/records";
import { getT } from "@/i18n/server";

// 관리 > AI로 작성. 자료 라이브러리, 작업(자료·요청·초안) 저장, AI 실행. 운영진 이상, 각자 자기 API 키로.
const ID = /^[a-f0-9]{16}$/;

export async function GET(req: NextRequest) {
  const t = await getT("admin");
  const g = await adminGuard({ write: false }); if (g.err) return g.err;
  const sub = g.c.user.sub;
  const id = req.nextUrl.searchParams.get("id");
  if (id) { const w = await getWork(sub, id); return w ? NextResponse.json({ work: w }) : bad(t("apiAdminWork.couldntFindTheWork"), 404); }
  const [works, evidence, ai, refs, prefs] = await Promise.all([listWorks(sub), listEvidence(sub), resolveAi(sub, g.c.user.grade), workRefs(sub), getPrefs(sub)]);
  // 자료마다 넣은 작업 번호(라이브러리에서 '어느 작업에 썼는지', 작업을 지울 때 '이 작업에만 쓴 자료' 계산)
  const usedIn: Record<string, string[]> = {};
  for (const [wid, ids] of refs) for (const e of ids) (usedIn[e] ??= []).push(wid);
  return NextResponse.json({ works, prefs, evidence: evidence.map((e) => ({ ...e, usedIn: usedIn[e.id] ?? [] })), ai: ai ? `${AI_PROVIDERS[ai.cfg.provider].name} · ${ai.cfg.model}${ai.cfg.shared ? t("apiAdminWork.siteSharedKey") : ""}` : null });
}

type Body = {
  action?: string; id?: string; title?: string; style?: string; refs?: { id?: string; role?: string; num?: string }[]; draft?: string; prevDraft?: string; keep?: boolean;
  prompt?: string; kind?: string; name?: string; text?: string; media?: string; eid?: string; eids?: string[]; slug?: string; drop?: string; from?: string; snippets?: string[]; ref?: string;
};

export async function POST(req: Request) {
  const t = await getT("admin");
  const g = await adminGuard(); if (g.err) return g.err;
  const sub = g.c.user.sub;
  const b = (await req.json().catch(() => ({}))) as Body;

  if (b.action === "new") {
    // from: 같은 자료로 새 작업(발행한 작업의 자료·말투를 그대로 가져온다)
    const from = b.from ? await getWork(sub, String(b.from)) : null;
    return NextResponse.json({ work: await newWork(sub, from ?? undefined) });
  }
  if (b.action === "prefs") {
    const style = b.style && STYLES.includes(b.style as Style) ? (b.style as Style) : undefined;
    const snippets = Array.isArray(b.snippets) ? [...new Set(b.snippets.map((x) => String(x).trim().slice(0, 300)).filter(Boolean))].slice(0, 12) : undefined;
    await savePrefs(sub, { style, snippets });
    return NextResponse.json({ ok: true });
  }

  if (b.action === "addText") {
    const kind = b.kind === "code" || b.kind === "memo" ? b.kind : "text";
    const text = String(b.text ?? "");
    if (!text.trim()) return bad(t("apiAdminWork.theContentIsEmpty"));
    if (text.length > TEXT_MAX) return bad(t("apiAdminWork.eachItemCanBe", { v: TEXT_MAX / 1000 }));
    if ((await listEvidence(sub)).length >= EVIDENCE_MAX) return bad(t("apiAdminWork.theLibraryCanHold", { EVIDENCE_MAX }));
    const name = String(b.name ?? "").trim() || (kind === "memo" ? t("apiAdminWork.memo", { v: text.trim().slice(0, 20) }) : t("apiAdminWork.material"));
    const ev = await addTextEvidence(sub, kind, name, text);
    await countAi(`ev${kind[0].toUpperCase()}${kind.slice(1)}`);
    return NextResponse.json({ evidence: ev });
  }
  // 내 기록에서: 고를 목록 / 자료로 넣기(지난 글, 반응, 지난 작업)
  if (b.action === "records") return NextResponse.json({ records: await listRecords(sub, b.id ? String(b.id) : undefined) });
  if (b.action === "addRecord") {
    const kind = (["post", "reply", "work"] as const).find((k) => k === b.kind) as RecordKind | undefined;
    if (!kind) return bad(t("apiAdminWork.unknownRecordToImport"));
    if ((await listEvidence(sub)).length >= EVIDENCE_MAX) return bad(t("apiAdminWork.theLibraryCanHold", { EVIDENCE_MAX }));
    const rec = await recordText(sub, kind, String(b.ref ?? "").slice(0, 200));
    if (!rec) return bad(kind === "work" ? t("apiAdminWork.theWorkHasNo") : kind === "reply" ? t("apiAdminWork.thisPostHasNo") : t("apiAdminPosts.couldntFindThePost2"), 404);
    const ev = await addTextEvidence(sub, kind, rec.name, rec.text.slice(0, TEXT_MAX), rec.source);
    await countAi(`ev${kind[0].toUpperCase()}${kind.slice(1)}`);
    return NextResponse.json({ evidence: ev });
  }
  if (b.action === "addPhoto") {
    const mid = String(b.media ?? "");
    if (!ID.test(mid)) return bad(t("apiAdminSeo.couldntFindThePhoto"));
    const m = (await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: `MEDIA#${mid}`, SK: "META" } }))).Item;
    if (!m || m.status !== "ready") return bad(t("apiAdminSeo.thePhotoIsntReady"));
    if (m.by !== sub) return bad(t("apiAdminWork.youCanOnlyUse"), 403);
    const ev = await addPhotoEvidence(sub, String(b.name ?? m.name ?? t("apiAdminWork.photo")), { key: `media/${mid}`, w: Number(m.w) || 0, h: Number(m.h) || 0, exif: m.exif || undefined });
    await countAi("evPhoto");
    return NextResponse.json({ evidence: ev });
  }
  if (b.action === "removeEvidence") {
    const ids = Array.isArray(b.eids) ? b.eids.slice(0, 100).map(String) : [String(b.eid ?? "")];
    for (const e of ids) await removeEvidence(sub, e);
    return NextResponse.json({ ok: true, removed: ids.length });
  }

  const w = await getWork(sub, String(b.id ?? ""));
  if (!w) return bad(t("apiAdminWork.couldntFindTheWork"), 404);

  if (b.action === "delete") {
    // drop: none(작업만) / text(이 작업에만 쓴 글·코드·메모도) / all(사진 자료도 라이브러리에서). 발행한 글은 그대로 남는다.
    const dropped = b.drop === "text" || b.drop === "all" ? await dropEvidenceOf(sub, w, { photos: b.drop === "all" }) : 0;
    await deleteWork(sub, w.id);
    return NextResponse.json({ ok: true, dropped });
  }

  if (b.action === "save" || b.action === "run") {
    // 고친 내용(제목·스타일·자료·초안·보관)을 먼저 저장한다
    if (b.title !== undefined) w.title = String(b.title).trim().slice(0, 120);
    if (b.style && STYLES.includes(b.style as Style)) w.style = b.style as Style;
    if (typeof b.keep === "boolean") w.keep = b.keep;
    if (b.prevDraft !== undefined && String(b.prevDraft).length <= 60000) w.prevDraft = String(b.prevDraft);
    if (b.draft !== undefined) {
      const d = String(b.draft);
      if (d.length > 60000) return bad(t("apiAdminWork.draftsCanBeSaved"));
      w.draft = d;
    }
    if (Array.isArray(b.refs)) {
      const evs = new Map((await listEvidence(sub)).map((e) => [e.id, e]));
      const old = new Map(w.refs.map((r) => [r.id, r]));
      const refs: WorkRef[] = [];
      for (const r of b.refs.slice(0, WORK_REFS_MAX)) {
        const e = evs.get(String(r.id));
        if (!e || refs.some((x) => x.id === e.id)) continue;
        const role: Role = r.role && ROLES.includes(r.role as Role) ? (r.role as Role) : "fact";
        refs.push({ id: e.id, role, ...(e.kind === "photo" ? { num: old.get(e.id)?.num } : {}) });
      }
      const photos = refs.filter((r) => evs.get(r.id)?.kind === "photo");
      if (photos.length > WORK_PHOTOS_MAX) return bad(t("apiAdminWork.aWorkCanInclude", { WORK_PHOTOS_MAX }));
      // 사진 번호는 한 번 정하면 바꾸지 않는다(초안의 ![](photo:01)이 계속 같은 사진을 가리키게)
      const used = new Set(photos.map((r) => r.num).filter(Boolean));
      for (const r of photos) {
        if (r.num) continue;
        let n = 1; while (used.has(String(n).padStart(2, "0"))) n++;
        r.num = String(n).padStart(2, "0"); used.add(r.num);
      }
      w.refs = refs;
    }
    if (b.action === "save") { await putWork(sub, w); return NextResponse.json({ work: w }); }

    if (w.status !== "open") return bad(t("apiAdminWork.thisWorkIsAlready"));
    const prompt = String(b.prompt ?? "").trim().slice(0, 4000);
    if (!prompt && !w.refs.length) return bad(t("apiAdminWork.addMaterialOrWrite"));
    if (!prompt && w.draft) return bad(t("apiAdminWork.describeHowToChange"));
    const ai = await resolveAi(sub, g.c.user.grade);
    if (!ai) return bad(t("apiAdminAiManage.noAiConnectionAdd"));
    w.turns = [...w.turns, { prompt: prompt || t("ws.materialOnly"), at: new Date().toISOString() }].slice(-20);
    await putWork(sub, w);
    const job = await createAiJob(sub, ai.ref, { mode: "work", work: w.id, prompt });
    if (typeof job !== "string") return bad(job.error, 429);
    await countAi(w.turns.length === 1 ? "workDraft" : "workRevise");
    return NextResponse.json({ job, work: w });
  }

  if (b.action === "sources") {
    const block = String(b.text ?? "").slice(0, 8000);
    if (!block.trim()) return bad(t("apiAdminWork.theParagraphIsEmpty"));
    return NextResponse.json({ sources: await findSources(sub, w, block) });
  }

  if (b.action === "part") {
    // 이 문단만 다시 쓰기: 지금 초안과 자료를 함께 보내되, 고친 문단 하나만 받는다
    if (w.status !== "open") return bad(t("apiAdminWork.thisWorkIsAlready2"));
    const part = String(b.text ?? "").trim().slice(0, 8000), instruction = String(b.prompt ?? "").trim().slice(0, 500);
    if (!part) return bad(t("apiAdminWork.chooseAParagraphTo"));
    const ai = await resolveAi(sub, g.c.user.grade);
    if (!ai) return bad(t("apiAdminAiManage.noAiConnectionAdd"));
    const job = await createAiJob(sub, ai.ref, { mode: "part", work: w.id, prompt: instruction || "이 문단을 더 낫게 다시 써 줘.", context: part }); // AI 프롬프트 i18n-ok
    if (typeof job !== "string") return bad(job.error, 429);
    await countAi("workPart");
    return NextResponse.json({ job });
  }

  if (b.action === "published") {
    const slug = String(b.slug ?? "");
    if (!/^[a-z0-9-]{2,64}$/.test(slug)) return bad(t("apiAdminWork.thePostAddressIsnt"));
    w.status = "published"; w.slug = slug;
    await putWork(sub, w);
    const dropped = await dropUsedEvidence(sub, w);
    await countAi("workPublished");
    return NextResponse.json({ ok: true, dropped });
  }
  return fail("err.unknownAction");
}
