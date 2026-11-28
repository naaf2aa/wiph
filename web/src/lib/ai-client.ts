import type { TFn } from "@/i18n/core";
/* 브라우저: AI 작업을 맡기고 결과가 나올 때까지 2초마다 확인한다(최대 limitMs). stop.current가 true면 그만둔다. */
export async function runAiJob(body: Record<string, unknown>, stop: { current: boolean }, tt: TFn<"public">, limitMs = 3 * 60_000): Promise<{ text: string; truncated?: boolean } | null> {
  const r = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: tt("follow.couldntReadTheServer") }));
  if (!r.ok) throw new Error(j.error ?? tt("aiClient.couldntHandItTo"));
  const until = Date.now() + limitMs;
  while (!stop.current) {
    if (Date.now() > until) throw new Error(tt("aiClient.itsTakingTooLong"));
    await new Promise((ok) => setTimeout(ok, 2000));
    if (stop.current) break;
    const s = await (await fetch(`/api/ai?job=${j.job}`)).json().catch(() => ({}));
    if (s.status === "done") return { text: s.text, truncated: s.truncated };
    if (s.status === "error") throw new Error(s.error || tt("aiClient.couldntGetTheAi"));
  }
  return null;
}

/** 최종 글에서 AI가 쓴 부분의 비율(글자 3개 묶음이 AI 결과에 얼마나 남아 있나). 0~1 */
export function aiShare(final: string, aiTexts: string[]): number {
  const norm = (s: string) => s.replace(/\s+/g, "");
  const f = norm(final);
  if (f.length < 3 || !aiTexts.length) return 0;
  const pool = new Set<string>();
  for (const t of aiTexts) { const n = norm(t); for (let i = 0; i + 3 <= n.length; i++) pool.add(n.slice(i, i + 3)); }
  let hit = 0, all = 0;
  for (let i = 0; i + 3 <= f.length; i++) { all++; if (pool.has(f.slice(i, i + 3))) hit++; }
  return all ? hit / all : 0;
}
/** 비율로 표시를 고른다: 절반 이상이면 AI 작성, 조금이라도 남았으면 AI 도움 */
export const labelFor = (share: number): "help" | "write" | null => (share >= 0.5 ? "write" : share >= 0.15 ? "help" : null);
