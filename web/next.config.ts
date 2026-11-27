import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 글은 요청마다 DB에서 읽는다(layout의 dynamic = "force-dynamic"). Cache Components는 캐시 전략을 정한 뒤에 켠다.
  poweredByHeader: false,
  // 사진은 올릴 때 크기별로 만들어 두므로 Next.js 이미지 최적화 함수를 배포하지 않는다.
  images: { unoptimized: true },
};

export default nextConfig;
