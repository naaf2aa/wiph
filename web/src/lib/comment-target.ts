import "server-only";
import { bstatus, getBoard, getBoardPost } from "./boards";
import { getCategories, getPost } from "./db";
import { getSettings } from "./settings";
import { boardRules, catRules, type Rules } from "./access";

/* 댓글이 달리는 글을 찾는다(댓글 API, 댓글 AI, 읽기 목록이 같이 쓴다). 그곳의 권한(rules)도 함께 돌려준다.
   비밀글·공개 전·사라진 게시판 글에는 댓글을 달 수 없다(forWrite). */
export type CTarget = { type: "post"; slug: string } | { type: "bpost"; board: string; no: number };
export type Resolved = { pk: string; board?: { id: string; no: number }; owner?: string; title: string; body: string; href: string; rules: Rules };

export async function resolveTarget(t: CTarget | undefined, forWrite: boolean): Promise<Resolved | null> {
  if (t?.type === "post") {
    const p = await getPost(String(t.slug)); if (!p) return null;
    const [s, cats] = await Promise.all([getSettings(), getCategories()]);
    return { pk: `POST#${p.slug}`, owner: (p as { author?: string }).author, title: p.title, body: p.body, href: `/posts/${p.slug}`, rules: catRules(p.category, cats, s.blogAi) };
  }
  if (t?.type === "bpost") {
    const b = await getBoard(String(t.board)); if (!b) return null;
    const p = await getBoardPost(b.id, Number(t.no)); if (!p) return null;
    if (forWrite && (p.secret || bstatus(p) === "scheduled" || bstatus(p) === "gone")) return null;
    return { pk: `BPOST#${b.id}#${p.no}`, board: { id: b.id, no: p.no }, owner: p.sub, title: p.title, body: p.body, href: `/board/${b.id}/${p.no}`, rules: boardRules(b) };
  }
  return null;
}
