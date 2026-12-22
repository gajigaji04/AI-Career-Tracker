import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import pinoHttp from "pino-http";

import authRouter from "./routes/auth.route";
import oauthRouter from "./routes/oauth.route";
import studyRouter from "./routes/study.route";
import projectRouter from "./routes/project.route";
import applicationRouter from "./routes/application.route";
import dashboardRouter from "./routes/dashboard.route";
import aiRouter from "./routes/ai.route";
import resumeRouter from "./routes/resume.route";
import calendarRouter from "./routes/calendar.route";
import jobPostingRouter from "./routes/jobPosting.route";
import publicJobPostingRouter from "./routes/publicJobPosting.route";
import adminRouter from "./routes/admin.route";
import githubRouter from "./routes/github.route";

import { errorHandler } from "./middlewares/error.middleware";
import { prisma } from "./prisma/prisma";
import { logger } from "./config/logger";
import { REQUEST_ID_HEADER, genReqId } from "./config/requestId";

import swaggerUi from "swagger-ui-express";
import { swaggerSpec } from "./config/swagger";

const app = express();

// CSP is already applied at the Nginx edge for the frontend; disabling it here avoids
// breaking Swagger UI's inline script at /api-docs while keeping helmet's other headers.
app.use(helmet({ contentSecurityPolicy: false }));

// ALLOWED_ORIGIN 은 콤마로 여러 개 지정 가능 (예: "https://a.com,http://localhost:5173")
const allowedOrigins = (process.env.ALLOWED_ORIGIN ?? "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    // 허용되지 않은 Origin 은 에러(500) 대신 CORS 헤더만 생략 → 브라우저가 차단
    origin: (origin, callback) => {
      callback(null, !origin || allowedOrigins.includes(origin));
    },
    credentials: true,
    // 내 데이터 내보내기 파일 이름·요청 id 를 프론트가 읽을 수 있게 노출 (다른 Origin 일 때 기본으로 숨겨짐)
    exposedHeaders: ["Content-Disposition", REQUEST_ID_HEADER],
  }),
);
app.use(cookieParser());
app.use(express.json());
// 요청마다 고유 ID를 붙여서, 장애가 나면 그 요청 하나의 로그만 골라 추적할 수 있게 함.
// 앞단이 X-Request-Id 를 넘기면 이어 쓰고, 응답 헤더 X-Request-Id 로 돌려준다 (config/requestId.ts).
app.use(
  pinoHttp({
    logger,
    genReqId,
    autoLogging: { ignore: (req) => req.url === "/health" },
    // 5xx 는 error, 4xx 는 warn 으로 남겨 로그 수집기에서 수준별로 걸러 볼 수 있게 한다
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
  }),
);

// 소셜 로그인은 /auth 보다 먼저 마운트 (경로가 /auth/oauth/... 라 authRouter 를 거치지 않게)
app.use("/auth/oauth", oauthRouter);
app.use("/auth", authRouter);
app.use("/studies", studyRouter);
app.use("/projects", projectRouter);
app.use("/applications", applicationRouter);
app.use("/dashboard", dashboardRouter);
app.use("/ai", aiRouter);
app.use("/resumes", resumeRouter);
app.use("/calendar", calendarRouter);
app.use("/job-postings", jobPostingRouter);
app.use("/public-job-postings", publicJobPostingRouter);
app.use("/admin", adminRouter);
app.use("/github", githubRouter);

app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({ status: "ok", db: "connected" });
  } catch {
    res.status(503).json({ status: "error", db: "disconnected" });
  }
});

app.use(errorHandler);

export default app;
