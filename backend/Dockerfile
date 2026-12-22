# 빌드 단계: 개발 의존성까지 설치해 TypeScript 를 빌드한 뒤, 운영 의존성만 남긴다.
FROM node:20-alpine AS build
WORKDIR /app

# postinstall 의 prisma generate 가 스키마를 읽으므로 npm ci 전에 복사한다
COPY package*.json ./
COPY src/prisma ./src/prisma
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build \
  && rm -rf dist/tests \
  && npm prune --omit=dev \
  && npm cache clean --force

# 실행 단계: 빌드 결과와 운영 의존성만 담는다.
# 파일 소유자는 COPY --chown 으로 정한다 (chown -R 을 따로 돌리면 node_modules 가 레이어에 한 번 더 복사됨).
FROM node:20-alpine
WORKDIR /app
# 개발 의존성(pino-pretty 등)이 없으므로 운영 모드가 기본값이다. docker-compose 의 env_file(.env) 값이 있으면 그 값이 우선한다
ENV NODE_ENV=production

COPY --from=build --chown=node:node /app/package*.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/src/prisma ./src/prisma
COPY --from=build --chown=node:node /app/dist ./dist

USER node

EXPOSE 3000
# 마이그레이션은 컨테이너 시작 때 하지 않고 배포 단계에서 따로 한다 (docker-compose.yml 의 migrate 서비스,
# scripts/deploy-image.sh). 실패하면 서버 컨테이너를 바꾸지 않고, 재시작·롤백 때 마이그레이션이 다시 돌지 않는다.
# exec 형식이라 node 가 PID 1 이 되어 docker stop 의 SIGTERM 으로 graceful shutdown 이 동작한다.
CMD ["node", "dist/server.js"]
