import { DynamoDBClient, GetItemCommand } from "@aws-sdk/client-dynamodb";
import { NextResponse, type NextRequest } from "next/server";

// 1) CloudFront만 이 서버(Lambda 함수 URL)에 들어올 수 있게 한다.
//    CloudFront가 붙이는 X-Origin-Verify 값이 환경 변수 ORIGIN_VERIFY와 같아야 한다(CRM과 같은 방식). 로컬(값 없음)은 건너뛴다.
// 2) 보안 헤더 CSP: 스크립트는 요청마다 새로 만든 nonce가 붙은 것만 실행한다.
//    스타일은 화면 곳곳의 style 속성(코드 색칠 포함) 때문에 인라인을 허용한다.
//    사진·파일은 브라우저가 S3에 바로 올리므로 connect-src에 S3 주소를 넣는다.
const REGION = process.env.AWS_REGION ?? "ap-northeast-2";
// 3) 광고(애드센스)를 켜 두면 광고가 쓰는 그림·프레임·통신 주소가 많고 자주 바뀌어 https 전체를 허용한다.
//    스크립트는 그대로 nonce가 있어야 실행된다. 켜짐 여부는 1분마다 DB에서 다시 읽는다.
let ads = { on: false, at: 0 };
let dbc: DynamoDBClient | null = null;
async function adsOn(): Promise<boolean> {
  const table = process.env.TABLE_NAME;
  if (!table) return false;
  if (Date.now() - ads.at < 60_000) return ads.on;
  try {
    dbc ??= new DynamoDBClient({ region: REGION });
    const r = await dbc.send(new GetItemCommand({ TableName: table, Key: { PK: { S: "SITE" }, SK: { S: "ADS" } }, ProjectionExpression: "#o, #c", ExpressionAttributeNames: { "#o": "on", "#c": "client" } }));
    ads = { on: !!r.Item?.on?.BOOL && /^ca-pub-\d{16}$/.test(r.Item?.client?.S ?? ""), at: Date.now() };
  } catch { ads = { on: ads.on, at: Date.now() }; }
  return ads.on;
}
const PRIVATE_PATH = /^\/(admin|api|me|login|welcome|otp|notifications)(\/|$)/;

export async function proxy(request: NextRequest) {
  const expected = process.env.ORIGIN_VERIFY;
  if (expected && request.headers.get("x-origin-verify") !== expected) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const ad = !PRIVATE_PATH.test(request.nextUrl.pathname) && (await adsOn());
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${ad ? " https:" : ""}`,
    "font-src 'self'",
    `connect-src 'self' https://*.s3.${REGION}.amazonaws.com https://s3.${REGION}.amazonaws.com${ad ? " https:" : ""}`,
    "media-src 'self'",
    "worker-src 'self'", // 웹 푸시 서비스 워커(/sw.js). strict-dynamic이 'self'를 무시하므로 따로 적는다
    `frame-src https://www.youtube-nocookie.com${ad ? " https:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("x-wip-path", request.nextUrl.pathname); // 레이아웃이 관리 화면인지 알도록(템플릿 스킨은 관리 화면에 쓰지 않는다)
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  return res;
}

export const config = {
  // 정적 파일은 CloudFront가 S3에서 바로 주므로 거치지 않는다.
  matcher: ["/((?!_next/static|_next/image|skin-assets/).*)"], // 스킨 파일은 자기 CSP(스크립트 막음)를 붙인다
};
