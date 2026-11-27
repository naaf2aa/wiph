import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/auth/guard";
import { renderMarkdown } from "@/lib/markdown";
import { fillMedia } from "@/lib/media";
import type { Photo } from "@/lib/types";

// 글쓰기 미리보기: 저장할 때와 같은 변환을 거친 HTML
export async function POST(req: Request) {
  const g = await adminGuard(); if (g.err) return g.err;
  const { body, photos } = (await req.json().catch(() => ({}))) as { body?: string; photos?: Record<string, Photo> };
  const html = await renderMarkdown(String(body ?? "").slice(0, 200_000), photos ?? {});
  return NextResponse.json({ html: fillMedia(html) });
}
