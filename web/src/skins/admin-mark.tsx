"use client";

import { useBrand } from "@/components/brand-context";
import { siteSkin } from "./site";

/** 관리자 댓글 옆 표시: 사이트 전용 스킨에 그림 로고가 있을 때만. 없으면 null */
export function AdminMark({ id }: { id: string }) {
  const skin = useBrand().skin;
  if (!siteSkin?.Logo || skin !== siteSkin.id) return null;
  const L = siteSkin.Logo;
  return <L id={id} />;
}
