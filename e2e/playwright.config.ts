import { defineConfig, devices } from "@playwright/test";

/**
 * 핵심 흐름·소셜 로그인 E2E. 가짜 Groq 서버 → 백엔드(빌드 후 실행, 가짜 소셜 제공자) → 프론트(Vite) 를 띄우고 브라우저로 확인한다.
 * 개발 서버(3000/5173)와 겹치지 않게 별도 포트를 쓰고, 이미 떠 있는 서버는 재사용하지 않는다.
 *
 * 필요한 환경 변수
 * - E2E_DATABASE_URL: 테스트용 PostgreSQL (마이그레이션 적용된 상태, localhost·127.0.0.1 만 허용)
 * - PW_CHANNEL (선택): 로컬에서 시스템 Chrome 을 쓰려면 "chrome" (브라우저 다운로드 없이 실행)
 */
const API_PORT = 3100;
const WEB_PORT = 5180;
const GROQ_PORT = 4010;

const databaseUrl = process.env.E2E_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("E2E_DATABASE_URL 이 필요합니다 (마이그레이션을 적용한 테스트용 로컬 PostgreSQL).");
}
const dbHost = new URL(databaseUrl).hostname;
if (!["localhost", "127.0.0.1"].includes(dbHost)) {
  throw new Error(`E2E 는 로컬 DB 에서만 실행합니다 (현재 호스트: ${dbHost}).`);
}

const webOrigin = `http://localhost:${WEB_PORT}`;
const groqUrl = `http://127.0.0.1:${GROQ_PORT}`;
process.env.E2E_MOCK_GROQ_URL = groqUrl;
process.env.E2E_API_URL = `http://localhost:${API_PORT}`;

export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: webOrigin,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
      },
    },
  ],
  webServer: [
    {
      command: "node mock-groq.mjs",
      url: `${groqUrl}/health`,
      env: { MOCK_GROQ_PORT: String(GROQ_PORT) },
      reuseExistingServer: false,
    },
    {
      command: "node start-backend.mjs",
      url: `http://localhost:${API_PORT}/health`,
      timeout: 180_000,
      env: {
        E2E_API_PORT: String(API_PORT),
        E2E_DATABASE_URL: databaseUrl,
        E2E_WEB_ORIGIN: webOrigin,
        E2E_GROQ_URL: groqUrl,
      },
      reuseExistingServer: false,
    },
    {
      command: `npm run dev -- --port ${WEB_PORT} --strictPort`,
      cwd: "../frontend",
      url: webOrigin,
      timeout: 120_000,
      env: { VITE_API_URL: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
    },
  ],
});
