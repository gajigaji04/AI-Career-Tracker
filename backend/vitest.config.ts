import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    exclude: ["**/node_modules/**", "**/dist/**"],
    // npm run test:coverage → 터미널 요약 + coverage/index.html (coverage/ 는 .gitignore)
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/tests/**", "src/server.ts"],
      reporter: ["text-summary", "text", "html"],
      // 비즈니스 로직(services/)은 80% 아래로 떨어지면 실패
      thresholds: {
        "src/services/**": { statements: 80, branches: 80, functions: 80, lines: 80 },
      },
    },
  },
});
