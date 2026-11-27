"use client";

import { useRouter } from "next/navigation";
import { Icon } from "./Icon";

/* 글 위의 "뒤로" 버튼: 사이트 안에서 왔으면 브라우저 뒤로가기(스크롤 위치 유지), 밖에서 바로 들어왔으면 목록으로 */
export function BackLink({ fallback, label }: { fallback: string; label: string }) {
  const router = useRouter();
  return (
    <a className="back-link" href={fallback} onClick={(e) => {
      let internal = false;
      try { internal = !!document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1; } catch { /* 무시 */ }
      if (internal) { e.preventDefault(); router.back(); }
    }}><Icon name="left" />{label}</a>
  );
}
