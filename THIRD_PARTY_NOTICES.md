# 제3자 구성 요소 고지

이 소프트웨어는 아래 오픈 소스 구성 요소를 포함하거나 사용해요. 각 구성 요소의 저작권과 라이선스는 원저작자에게 있어요.

## 글꼴

| 이름 | 라이선스 | 포함 위치 |
|---|---|---|
| Pretendard (Kil Hyung-jin) | SIL Open Font License 1.1 | `web/src/fonts/pretendard/`, 라이선스 전문은 `web/src/app/pretendard.css` 머리말 |
| JetBrains Mono (JetBrains) | SIL Open Font License 1.1 | 빌드할 때 next/font로 받아 함께 배포 |

## 사이트(web)의 주요 의존성

| 이름 | 라이선스 |
|---|---|
| Next.js, React, React DOM | MIT |
| TipTap(@tiptap/*), ProseMirror | MIT |
| unified, remark-*, rehype-* | MIT |
| Shiki | MIT |
| jose, otpauth, qrcode | MIT |
| AWS SDK for JavaScript v3(@aws-sdk/*) | Apache-2.0 |
| OpenNext(@opennextjs/aws, 빌드 도구) | MIT |

전체 의존성 트리는 MIT, Apache-2.0, ISC, BSD 계열이 대부분이에요. 저작권 고지가 필요한 라이선스의 고지문은 각 패키지(`node_modules/<패키지>/LICENSE`)에 들어 있고, 배포할 때 함께 나가요.

## 사진 처리 Lambda(infra/image)

| 이름 | 라이선스 | 비고 |
|---|---|---|
| sharp | Apache-2.0 | |
| libvips(sharp가 함께 배포하는 미리 빌드된 바이너리) | LGPL-3.0-or-later | 수정하지 않은 동적 라이브러리로 사용해요. 소스: https://github.com/libvips/libvips |
| libheif-js, heic-decode | LGPL-3.0 / ISC | HEIC 사진 변환 |
| exifr | MIT | |

## 도구(tools/import-wordpress)

| 이름 | 라이선스 |
|---|---|
| fast-xml-parser | MIT |
| turndown | MIT |
