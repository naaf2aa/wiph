import "server-only";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { bumpContent, memo } from "./content-cache";

/* 관리 > 광고(구글 애드센스). PK SITE, SK ADS 한 항목.
   - client: 게시자 ID(ca-pub-숫자 16자리). /ads.txt도 이 값으로 만든다
   - on: 켜면 공개 화면(관리·내 정보·로그인 화면 제외)에 애드센스 스크립트를 넣는다
   - auto: 자동 광고(애드센스 화면에서 켠 자동 광고가 알아서 자리를 잡는다)
   - slots: 직접 정한 자리의 광고 단위 ID(글 중간, 글 아래, 게시판 글 아래). 비우면 그 자리는 쓰지 않는다
   켜면 보안 헤더(CSP)도 광고가 쓰는 그림·프레임·통신을 허용하도록 넓힌다(proxy.ts). 스크립트는 여전히 nonce가 있어야 실행된다. */
export type AdSlots = { mid?: string; end?: string; board?: string };
export type AdsSettings = { client?: string; on?: boolean; auto?: boolean; slots?: AdSlots };
export const CLIENT_RE = /^ca-pub-\d{16}$/;
export const SLOT_RE = /^\d{6,12}$/;

export async function getAds(): Promise<AdsSettings> {
  if (!TABLE) return {};
  const [a] = await memo("ads", async () => {
    const r = await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "ADS" } }));
    const { PK: _p, SK: _s, ...rest } = (r.Item ?? {}) as Record<string, unknown>;
    void _p; void _s;
    return [rest as AdsSettings];
  });
  return a ?? {};
}
export async function saveAds(a: AdsSettings): Promise<void> {
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "ADS", ...a } }));
  await bumpContent();
}
/** 화면에 광고를 낼 수 있는 상태인가 */
export const adsLive = (a: AdsSettings) => !!(a.on && a.client && CLIENT_RE.test(a.client));
/** 사용자가 pub-… 나 ads.txt 줄, 스크립트 태그를 붙여 넣어도 ca-pub-숫자만 뽑는다 */
export function cleanClient(v: unknown): string | undefined {
  const m = /(?:ca-)?pub-(\d{16})/.exec(String(v ?? ""));
  return m ? `ca-pub-${m[1]}` : undefined;
}
