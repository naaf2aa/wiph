import type { OpenNextConfig } from "@opennextjs/aws/types/open-next.js";

// Lambda 함수 URL(응답 스트리밍) + CloudFront 구성.
// - 증분 캐시: S3(s3-lite). 버킷은 Terraform이 만들고 CACHE_BUCKET_* 환경 변수로 넘긴다.
// - 태그 캐시, 재검증 큐: 1단계에서는 쓰지 않는다(dummy). 글을 고치면 다시 그리는 기능은 2단계 이후에 붙인다.
// - 이미지 최적화 함수: 쓰지 않는다. 사진은 올릴 때 우리가 크기별로 만든다(next.config의 images.unoptimized).
const config = {
  default: {
    override: {
      wrapper: "aws-lambda-streaming",
      converter: "aws-apigw-v2",
      incrementalCache: "s3-lite",
      tagCache: "dummy",
      queue: "dummy",
    },
  },
  dangerous: {
    disableTagCache: true,
  },
} satisfies OpenNextConfig;

export default config;
