import { logger } from "./logger";

/**
 * 오류 추적 연결 지점. 지금은 외부 서비스에 보내지 않고(등록된 reporter 없음) 로그만 남는다.
 * Sentry 같은 서비스를 붙일 때는 server.ts 에서 DSN 이 있을 때만 setErrorReporter 로 등록한다
 * (패키지 추가·외부 계정은 별도 승인).
 *
 * 보내는 대상: 예상하지 못한 오류(500)와 프로세스 수준 오류. AppError(4xx·502 등 의도된 응답)는 보내지 않는다.
 * 요청 본문·쿼리·쿠키는 넣지 않는다 (개인정보·토큰 유출 방지).
 */
export interface ErrorContext {
  source: "request" | "unhandledRejection" | "uncaughtException";
  requestId?: string;
  method?: string;
  /** 쿼리 문자열을 뺀 경로 */
  path?: string;
  userId?: string;
}

export type ErrorReporter = (error: unknown, context: ErrorContext) => void;

let reporter: ErrorReporter | null = null;

export const setErrorReporter = (next: ErrorReporter | null) => {
  reporter = next;
};

export const reportError = (error: unknown, context: ErrorContext) => {
  if (!reporter) return;
  try {
    reporter(error, context);
  } catch (err) {
    // 보고 실패가 원래 요청 처리(500 응답)를 막지 않게 한다
    logger.warn({ err }, "error reporter failed");
  }
};
