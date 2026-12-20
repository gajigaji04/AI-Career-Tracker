import { Response, NextFunction } from "express";
import { AppError } from "../errors/AppError";
import { reportError } from "../config/errorReporter";
import type { AuthRequest } from "./auth.middleware";

export const errorHandler = (
  error: Error,
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  if (error instanceof AppError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  const requestId = String(req.id);
  req.log.error({ err: error }, "unhandled error");
  reportError(error, {
    source: "request",
    requestId,
    method: req.method,
    path: `${req.baseUrl}${req.path}`,
    ...(req.userId ? { userId: req.userId } : {}),
  });

  // 사용자가 오류를 알려 줄 때 이 값으로 해당 요청의 로그를 찾는다 (응답 헤더 X-Request-Id 와 같은 값)
  return res.status(500).json({
    success: false,
    message: "Internal Server Error",
    requestId,
  });
};
