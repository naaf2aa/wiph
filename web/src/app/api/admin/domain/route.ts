import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { adminGuard, bad, fail } from "@/lib/auth/guard";
import { ddb, TABLE } from "@/lib/aws";
import { callDeployer, isOneClick } from "@/lib/deploy";
import { getT } from "@/i18n/server";

// 관리 > 사이트 > 도메인(원클릭 설치만). 인증서 요청 → (운영자가 DNS에 레코드 넣기) → 연결(스택 매개변수 갱신) → 새 주소로 로그인 넘기기
export async function GET() {
  const tt = await getT("admin");
  const g = await adminGuard({ write: false, adminOnly: true }); if (g.err) return g.err;
  if (!isOneClick()) return bad(tt("apiAdminDomain.thisSiteChangesIts"), 404);
  const r = await callDeployer({ action: "domain-status" }).catch((e) => ({ error: (e as Error).message }));
  return r.error ? bad(r.error, 502) : NextResponse.json(r);
}

export async function POST(req: Request) {
  const tt = await getT("admin");
  const g = await adminGuard({ write: true, adminOnly: true }); if (g.err) return g.err;
  if (!isOneClick()) return bad(tt("apiAdminDomain.thisSiteChangesIts"), 404);
  const b = (await req.json().catch(() => ({}))) as { action?: string; domain?: string };
  if (b.action === "transfer") {
    // 새 주소에서 바로 로그인되게 하는 일회용 표(10분). 패스키는 주소마다 따로라 그 자리에서 새로 만든다
    const t = randomBytes(24).toString("base64url");
    await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: `TRANSFER#${t}`, SK: "META", sub: g.c.user.sub, ttl: Math.floor(Date.now() / 1000) + 600 } }));
    return NextResponse.json({ token: t });
  }
  const action = b.action === "apply" ? "domain-apply" : b.action === "request" ? "domain-request" : null;
  if (!action) return fail("err.unknownAction");
  const r = await callDeployer({ action, domain: b.domain }).catch((e) => ({ error: (e as Error).message }));
  return r.error ? bad(r.error) : NextResponse.json(r);
}
