FROM node:20-alpine
WORKDIR /app

RUN apk add --no-cache python3 make g++

COPY package*.json ./
COPY src/prisma ./src/prisma
RUN npm ci

COPY . .
RUN npm run build

RUN chown -R node:node /app
USER node

EXPOSE 3000
# 마이그레이션은 컨테이너 시작 때 하지 않고 배포 단계에서 따로 한다 (docker-compose.yml 의 migrate 서비스,
# scripts/deploy-image.sh). 실패하면 서버 컨테이너를 바꾸지 않고, 재시작·롤백 때 마이그레이션이 다시 돌지 않는다.
# exec 형식이라 node 가 PID 1 이 되어 docker stop 의 SIGTERM 으로 graceful shutdown 이 동작한다.
CMD ["node", "dist/server.js"]
