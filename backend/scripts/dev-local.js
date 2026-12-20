/**
 * 로컬 개발 서버 실행 (npm run dev:local)
 *
 * backend/.env 에는 운영 값(RDS 주소·AWS 키)이 들어 있을 수 있으므로 읽지 않고,
 * .env.example 값 + 로컬 DB(docker-compose.dev.yml)로 서버를 띄운다.
 * - DB 호스트는 127.0.0.1 로 고정 (이 PC 는 [::1]:5432 를 WSL 중계가 쓰고 있어 localhost 가 다른 곳으로 갈 수 있음)
 * - dotenv/config 가 읽을 파일을 .env.example 로 바꾼다 (DOTENV_CONFIG_PATH)
 * - Prisma Client 는 실행 시 backend/.env 를 따로 읽지만 이미 있는 키는 덮어쓰지 않는다.
 *   그래서 .env.example 에 주석으로만 적힌 키(LOG_LEVEL 등)도 그 기본값으로 미리 채운다
 * - AWS 키는 빈 값으로 둔다 (로컬에서는 S3 를 쓰지 않음 → 이력서 업로드·다운로드·AI 이력서 분석만 실패)
 */
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
const dotenv = require("dotenv");

const root = path.resolve(__dirname, "..");
const examplePath = path.join(root, ".env.example");
const exampleText = fs.readFileSync(examplePath, "utf8");
const example = dotenv.parse(exampleText);

// "# KEY=value" 처럼 주석으로 적힌 선택 항목의 기본값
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
  ...example,
  DATABASE_URL: (example.DATABASE_URL ?? "").replace("@localhost:", "@127.0.0.1:"),
  DOTENV_CONFIG_PATH: examplePath,
  // 프론트 dev 서버(VITE_API_URL 기본값)가 3000 으로 붙으므로 backend/.env 의 값을 쓰지 않게 고정
  PORT: process.env.PORT || "3000",
  AWS_ACCESS_KEY_ID: "",
  AWS_SECRET_ACCESS_KEY: "",
};

console.log(`[dev:local] .env.example + 로컬 DB (${env.DATABASE_URL.replace(/\/\/[^@]*@/, "//***@")})`);

const tsNodeDev = require.resolve("ts-node-dev/lib/bin.js");
const child = spawn(process.execPath, [tsNodeDev, "--respawn", "src/server.ts"], {
  cwd: root,
  env,
  stdio: "inherit",
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
