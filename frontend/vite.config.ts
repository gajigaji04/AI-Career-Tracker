import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/tests/setup.ts'],
    // npm run test:coverage → 터미널 요약 + coverage/index.html (coverage/ 는 .gitignore)
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/tests/**', 'src/main.tsx', 'src/**/*.d.ts'],
      reporter: ['text-summary', 'text', 'html'],
      // API·데이터 계층(api/·hooks/)은 80% 아래로 떨어지면 실패
      thresholds: {
        'src/api/**': { statements: 80, branches: 80, functions: 80, lines: 80 },
        'src/hooks/**': { statements: 80, branches: 80, functions: 80, lines: 80 },
      },
    },
  },
})
