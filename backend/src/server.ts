// 반드시 첫 import — 이후 모듈(Groq 클라이언트 등)이 로드 시점에 환경 변수를 읽기 때문.
// 그동안은 Prisma 6 Client 가 부수효과로 .env 를 읽어줘서 동작했지만 Prisma 7 에서 제거됨.
// 운영(Docker)은 compose env_file 로 주입되고 이미지에 .env 가 없으므로 영향 없음.
import "dotenv/config";
import app from "./app";
import { logger } from "./config/logger";
import { reportError } from "./config/errorReporter";
import { prisma } from "./prisma/prisma";
import { SANDBOX_SENDER_HINT, getMailFrom, isSandboxSender } from "./config/mail";
import { startAccountPurgeScheduler } from "./services/accountDeletion.service";

const port = Number(process.env.PORT) || 3000;
// docker stop 은 SIGTERM 후 10초 뒤 SIGKILL — 그 전에 스스로 종료되도록 여유를 둔다
const SHUTDOWN_TIMEOUT_MS = 8_000;

const server = app.listen(port, () => {
  logger.info(`server start http://localhost:${port}`);
  // 운영에서 샌드박스 발신 주소를 쓰면 비밀번호 재설정 메일이 실사용자에게 가지 않으므로 시작 시 경고한다
  if (process.env.NODE_ENV === "production" && isSandboxSender(getMailFrom())) {
    logger.warn(SANDBOX_SENDER_HINT);
  }
  // 탈퇴 유예(30일)가 지난 계정 삭제: 시작 1분 뒤 한 번, 이후 하루 1번
  startAccountPurgeScheduler();
});

let shuttingDown = false;

// 배포·재시작 시 새 요청은 받지 않고, 처리 중인 요청을 마친 뒤 DB 연결을 정리하고 종료
// exitCode: 프로세스 수준 오류로 끝낼 때는 1 (컨테이너 재시작 정책이 다시 띄운다)
const shutdown = (signal: string, exitCode = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "shutdown started");

  const forceExit = setTimeout(() => {
    logger.error("shutdown timed out — forcing exit");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  server.close(async (err) => {
    try {
      await prisma.$disconnect();
    } finally {
      logger.info("shutdown complete");
      process.exit(err ? 1 : exitCode);
    }
  });
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// 처리되지 않은 오류는 Node 기본 동작(즉시 종료) 대신 로그·오류 추적에 남긴 뒤 정리하고 종료한다.
// 오류 추적 서비스(Sentry 등)는 여기보다 먼저 setErrorReporter 로 등록한다 (config/errorReporter.ts)
process.on("unhandledRejection", (reason) => {
  logger.fatal({ err: reason }, "unhandled promise rejection");
  reportError(reason, { source: "unhandledRejection" });
  shutdown("unhandledRejection", 1);
});
process.on("uncaughtException", (error) => {
  logger.fatal({ err: error }, "uncaught exception");
  reportError(error, { source: "uncaughtException" });
  shutdown("uncaughtException", 1);
});
