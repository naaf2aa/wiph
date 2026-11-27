"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/* 템플릿 스킨을 쓸 때, 공개 화면 ↔ 운영 화면(관리·로그인)을 화면 안에서 오가면 틀이 바뀌어야 해서 한 번 새로 불러온다
   (루트 레이아웃은 화면 안 이동에서 다시 그려지지 않는다). */
const OPS = /^\/(admin|login|otp|setup)(\/|$)/;
export function ShellGuard({ ops }: { ops: boolean }) {
  const pathname = usePathname();
  useEffect(() => { if (OPS.test(pathname) !== ops) window.location.reload(); }, [pathname, ops]);
  return null;
}
