# WIPH 도커 이미지(실험판). 저장소 맨 위에서: docker build -f docker/Dockerfile -t wiph .
# 한 이미지에 앱(Next.js 단독 서버)과 작업 도우미(사진 변환·AI·예약 작업)가 함께 들어 있다.
# DB(ExtendDB+PostgreSQL)·저장소(Garage)·HTTPS(Caddy)는 docker/compose.yml이 따로 띄운다.
ARG NODE_IMAGE=node:22.21.1-bookworm-slim

FROM ${NODE_IMAGE} AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
# 배포판과 같은 중립 설정, 사이트 전용 스킨 없음(이름·주소 등은 설치 마법사와 SITE_URL이 정한다)
COPY infra/cfn/site.config.json ./site.config.json
RUN rm -rf src/skins/site && mkdir -p src/skins/site public && cp src/skins/none/* src/skins/site/
ARG WIPH_COMMIT=docker
RUN WIPH_STANDALONE=1 NEXT_PUBLIC_WIPH_DIST=1 NEXT_PUBLIC_CORE_COMMIT=${WIPH_COMMIT} NEXT_TELEMETRY_DISABLED=1 npx next build

FROM ${NODE_IMAGE} AS worker
WORKDIR /w
COPY docker/worker/package.json docker/worker/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM ${NODE_IMAGE}
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 WIPH_RUNTIME=docker PORT=3000
WORKDIR /app
COPY --from=web /src/web/.next/standalone ./
COPY --from=web /src/web/.next/static ./.next/static
COPY --from=web /src/web/public ./public
COPY --from=worker /w/node_modules ./worker/node_modules
COPY docker/worker/worker.mjs docker/worker/table.mjs docker/worker/storage.mjs docker/worker/setup-code.mjs ./worker/
COPY infra/image/index.mjs ./worker/image/index.mjs
COPY infra/ai/index.mjs ./worker/ai/index.mjs
COPY docker/start.mjs ./start.mjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "start.mjs"]
