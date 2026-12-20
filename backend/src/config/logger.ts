import pino from "pino";

const isProduction = process.env.NODE_ENV === "production";

// 요청·응답 로그(pino-http)에 토큰이 남지 않게 인증 헤더·쿠키를 가린다
export const LOG_REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
];

/** 환경과 무관한 공통 설정 (테스트에서 출력 스트림을 바꿔 그대로 쓴다) */
export const baseLoggerOptions: pino.LoggerOptions = {
  level: process.env.LOG_LEVEL ?? "info",
  // 여러 서비스 로그를 한곳(CloudWatch 등)에 모을 때 구분할 수 있게 서비스 이름을 붙인다
  base: { service: "careerhub-backend", pid: process.pid },
  redact: { paths: LOG_REDACT_PATHS, censor: "[REDACTED]" },
};

// 운영: 한 줄 JSON + ISO 시각 (로그 수집기가 그대로 파싱). 개발: pino-pretty
export const logger = pino(
  isProduction
    ? { ...baseLoggerOptions, timestamp: pino.stdTimeFunctions.isoTime }
    : {
        ...baseLoggerOptions,
        transport: { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss" } },
      },
);
