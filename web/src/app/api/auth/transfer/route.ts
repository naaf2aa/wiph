import { NextResponse, type NextRequest } from "next/server";
import { DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, SITE_URL, TABLE } from "@/lib/aws";
import { createSession } from "@/lib/auth/session";
import { getUser } from "@/lib/auth/users";
import { getT } from "@/i18n/server";

// 도메인을 바꾼 뒤 새 주소로 로그인 넘기기: 관리 화면이 만든 일회용 표를 쓰고, 새 주소에서 패스키를 만들게 한다
export async function GET(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t") ?? "";
  const to = (p: string) => NextResponse.redirect(new URL(p, SITE_URL));
  if (!/^[A-Za-z0-9_-]{32}$/.test(t)) return to("/login");
  const r = await ddb().send(new DeleteCommand({ TableName: TABLE, Key: { PK: `TRANSFER#${t}`, SK: "META" }, ReturnValues: "ALL_OLD" }));
  const it = r.Attributes;
  if (!it || it.ttl < Date.now() / 1000) return to("/login?error=" + encodeURIComponent((await getT("public"))("err.transferExpired")));
  const u = await getUser(String(it.sub));
  if (!u) return to("/login");
  await createSession(u, true);
  return to("/me?passkey=add#passkeys");
}
