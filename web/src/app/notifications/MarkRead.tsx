"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/* 화면을 연 뒤 한 번 모두 읽음으로 바꾸고, 메뉴의 숫자를 새로 그린다 */
export function MarkRead({ any }: { any: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!any) return;
    fetch("/api/notifications/read", { method: "POST" }).then(() => router.refresh()).catch(() => {});
  }, [any, router]);
  return null;
}
