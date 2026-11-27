import { NextResponse } from "next/server";
import { CHANGELOG } from "@/changelog";

// 최신 버전과 바뀐 점(제작자 사이트에서 의미가 있다). 설치한 사이트의 관리 화면이 하루 한 번 묻는다. 아무것도 받지 않는다.
export function GET() {
  return NextResponse.json({ latest: CHANGELOG[0].version, releases: CHANGELOG.slice(0, 20) }, { headers: { "cache-control": "public, max-age=3600, s-maxage=3600", "access-control-allow-origin": "*" } });
}
