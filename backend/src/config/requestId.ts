import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

export const REQUEST_ID_HEADER = "X-Request-Id";

// 앞단(Nginx 등)이 넘긴 값은 안전한 문자만 쓴 짧은 값일 때만 이어 쓴다 (로그 줄바꿈·주입 방지)
const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

export const resolveRequestId = (incoming: unknown): string =>
  typeof incoming === "string" && VALID_REQUEST_ID.test(incoming) ? incoming : randomUUID();

/**
 * pino-http genReqId: 요청마다 id 를 정해 로그(req.id)에 남기고 응답 헤더로도 돌려준다.
 * 사용자가 오류를 알려 줄 때 이 값으로 그 요청의 로그만 찾을 수 있다.
 */
export const genReqId = (req: IncomingMessage, res: ServerResponse): string => {
  const id = resolveRequestId(req.headers["x-request-id"]);
  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
};
