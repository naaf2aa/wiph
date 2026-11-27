/** 로그인 뒤 돌아갈 주소: 우리 사이트 안의 경로만 허용한다(다른 사이트로 보내는 열린 리다이렉트 방지). */
export function safeNext(v: string | null | undefined): string {
  if (!v || !v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\") || v.startsWith("/api/")) return "/";
  return v;
}
