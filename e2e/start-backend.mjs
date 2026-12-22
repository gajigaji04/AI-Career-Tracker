/**
 * E2E 용 백엔드 실행: backend 를 빌드(tsc → backend/dist)한 뒤 node dist/server.js 로 띄운다.
 *
 * backend/.env 에는 운영 값이 있을 수 있으므로 쓰지 않는다 (scripts/dev-local.js 와 같은 방식).
 * - dotenv 가 읽을 파일을 .env.example 로 바꾸고 (DOTENV_CONFIG_PATH),
 * - Prisma Client 가 backend/.env 를 따로 읽어도 덮어쓰지 않도록 .env.example 의 키(주석 처리된 선택 키 포함)를 전부 먼저 채운다.
 * - DB 는 E2E_DATABASE_URL (localhost 만 허용, playwright.config.ts 에서 확인), AI 는 가짜 Groq 서버,
 *   소셜 로그인은 가짜 제공자(OAUTH_MOCK).
 */
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../backend");
const dotenv = createRequire(path.join(backendDir, "package.json"))("dotenv");

const examplePath = path.join(backendDir, ".env.example");
const exampleText = readFileSync(examplePath, "utf8");
const commentedDefaults = dotenv.parse(
  exampleText
    .split(/\r?\n/)
    .filter((line) => /^#\s*[A-Z][A-Z0-9_]*=/.test(line))
    .map((line) => line.replace(/^#\s*/, ""))
    .join("\n"),
);

const env = {
  ...process.env,
  ...commentedDefaults,
  ...dotenv.parse(exampleText),
  NODE_ENV: "development",
  DOTENV_CONFIG_PATH: examplePath,
  PORT: process.env.E2E_API_PORT,
  DATABASE_URL: process.env.E2E_DATABASE_URL,
  ALLOWED_ORIGIN: process.env.E2E_WEB_ORIGIN,
  FRONTEND_URL: process.env.E2E_WEB_ORIGIN,
  // 소셜 로그인은 가짜 제공자로 (실제 제공자 키가 있어도 쓰지 않는다). 콜백은 E2E 백엔드 포트로 돌아온다
  OAUTH_MOCK: "true",
  OAUTH_REDIRECT_BASE_URL: `http://localhost:${process.env.E2E_API_PORT}`,
  GROQ_API_KEY: "e2e-dummy-key",
  GROQ_BASE_URL: process.env.E2E_GROQ_URL,
  RESEND_API_KEY: "re_dummy",
  SOLAPI_API_KEY: "",
  SOLAPI_API_SECRET: "",
  SOLAPI_SENDER_NUMBER: "",
  AWS_ACCESS_KEY_ID: "",
  AWS_SECRET_ACCESS_KEY: "",
};

const build = spawnSync("npx tsc -p .", { cwd: backendDir, env, stdio: "inherit", shell: true });
if (build.status !== 0) process.exit(build.status ?? 1);

const child = spawn(process.execPath, ["dist/server.js"], { cwd: backendDir, env, stdio: "inherit" });
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
