"use client";

import { useSyncExternalStore } from "react";

// 브라우저 저장소에 둔 화면 설정(보기 방식, 화면 모드, 인트로 재생)을 읽는다.
// 서버 렌더링 때는 기본값을 쓰고, 화면이 붙은 뒤 저장된 값으로 바뀐다. 저장소를 못 쓰면 기본값을 유지한다.
const listeners = new Set<() => void>();

export function setStored(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* 저장 불가(개인 정보 보호 모드 등) */ }
  listeners.forEach((l) => l());
}

export function useStored(key: string, fallback: string): string {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      window.addEventListener("storage", cb);
      return () => { listeners.delete(cb); window.removeEventListener("storage", cb); };
    },
    () => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } },
    () => fallback,
  );
}
