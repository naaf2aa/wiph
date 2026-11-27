"use client";

import { useRouter } from "next/navigation";
import { DmThread } from "./DmThread";

/* /messages/<닉네임> 화면: 뒤로가기는 쪽지함 목록으로 */
export function DmThreadPage({ nick }: { nick: string }) {
  const router = useRouter();
  return <DmThread nick={nick} onBack={() => router.push("/messages")} />;
}
